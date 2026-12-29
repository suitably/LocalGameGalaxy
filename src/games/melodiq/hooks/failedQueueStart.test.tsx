// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Notify } from '../../../hooks/notifyContextCore';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { WebRTCMockProvider } from '../audio/WebRTCContext';
import type { Song } from '../db';
import type { MelodiqParticipant } from '../types';
import { advanceQueue } from './miniPlayerNext';
import { QueueProvider } from './QueueProvider';
import { useQueue, type QueueItem } from './queueContext';
import { useMelodiqPlayback } from './useMelodiqPlayback';

// TV, phones and microphones: not part of this test
vi.mock('./useMelodiqGlobalEvents', () => ({ useMelodiqGlobalEvents: () => {} }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const noop = () => {};

const singers = (name: string) => [{ id: name, name }] as unknown as MelodiqParticipant[];
const entry = (id: string): QueueItem => ({
  id: `q-${id}`,
  song: { id, title: `Title ${id}`, artist: 'Artist' },
  addedAt: 1,
  requester: 'Ann',
  requesterId: 'phone-ann',
  participants: singers(`singer ${id}`),
});

/** The server's open answers, by song id; the test gives them itself. */
let answers: Record<string, { found: () => void; fail: () => void }>;
const getSongById = vi.fn(
  (id: string) =>
    new Promise<Song | undefined>((resolve, reject) => {
      answers[id] = {
        found: () => resolve(entry(id).song as Song),
        fail: () => reject(new Error('API Request Timeout')),
      };
    }),
);
const answer = (id: string, how: 'found' | 'fail') => act(async () => answers[id][how]());

const notify = vi.fn<Notify>();
let host: ReturnType<typeof useMelodiqPlayback> & ReturnType<typeof useQueue>;

function Host() {
  const queue = useQueue();
  const playback = useMelodiqPlayback({
    ...queue,
    isClient: false,
    clientRole: null,
    isTVConnected: false,
    getSongById,
    playSongOnTV: async () => true,
    sendRemoteCommand: noop,
    setFeedbackMessage: notify,
    setCurrentView: noop,
    jobs: [],
    refreshSongs: async () => [],
    retryDownload: noop,
    songs: [],
    lastEvent: null,
    manager: null,
    currentView: 'Home',
  });
  useEffect(() => {
    host = { ...queue, ...playback };
  });
  return null;
}

function openMelodiq() {
  const root = createRoot(document.createElement('div'));
  act(() =>
    root.render(
      <MemoryRouter>
        <WebRTCMockProvider>
          <QueueProvider>
            <Host />
          </QueueProvider>
        </WebRTCMockProvider>
      </MemoryRouter>,
    ),
  );
  return () => act(() => root.unmount());
}

/** What the mini player's "next" and the end of a song do. */
const next = () =>
  act(async () => {
    advanceQueue({
      queue: host.queue,
      popNext: host.popNext,
      onSelectSong: host.handleSelectSong,
      setNowPlaying: host.setNowPlaying,
      setRemoteSong: host.setRemoteSong,
      isTVConnected: false,
    });
  });
const tryAgain = (call = 0) => act(async () => notify.mock.calls[call][2]?.onClick());
const queued = () => host.queue.map((item) => item.song.id);
const stored = () =>
  (storage.getJson(STORAGE_KEYS.QUEUE, []) as QueueItem[]).map((item) => item.song.id);

describe('a queue entry whose start fails (#2257)', () => {
  let leave = noop;
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(noop);
    answers = {};
    storage.setJson(STORAGE_KEYS.QUEUE, [entry('a'), entry('b')]);
    leave = openMelodiq();
  });
  afterEach(() => {
    leave();
    vi.restoreAllMocks();
    storage.remove(STORAGE_KEYS.QUEUE);
    storage.remove(STORAGE_KEYS.NOW_PLAYING);
  });

  it('is the head again, with its singers and requester, and does not start by itself', async () => {
    await next();
    expect(queued()).toEqual(['b']);
    await answer('a', 'fail');

    expect(queued()).toEqual(['a', 'b']);
    expect(host.queue[0]).toMatchObject({
      id: 'q-a',
      requester: 'Ann',
      requesterId: 'phone-ann',
      participants: singers('singer a'),
    });
    expect(stored()).toEqual(['a', 'b']);
    expect(getSongById).toHaveBeenCalledOnce();
    expect(host.selectedSong).toBeNull();
    expect(notify).toHaveBeenCalledOnce();
  });

  it('leaves the session of the ended song alone, which would play it again', async () => {
    await next();
    await answer('a', 'found');
    const session = host.sessionInstanceId;
    await next();
    await answer('b', 'fail');
    expect(host.sessionInstanceId).toBe(session);
    expect(host.selectedSong?.id).toBe('a');
    await next();
    await answer('b', 'found');
    expect(host.sessionInstanceId).toBe(session + 1);
    expect(host.selectedSong?.id).toBe('b');
  });

  it('starts with the next "next"', async () => {
    await next();
    await answer('a', 'fail');
    await next();
    await answer('a', 'found');
    expect(host.selectedSong?.id).toBe('a');
    expect(queued()).toEqual(['b']);
  });

  it('leaves the queue when "Try again" starts it, and comes back when that fails too', async () => {
    await next();
    await answer('a', 'fail');
    await tryAgain();
    expect(queued()).toEqual(['b']);
    await answer('a', 'fail');
    expect(queued()).toEqual(['a', 'b']);

    await tryAgain(1);
    await answer('a', 'found');
    expect(host.selectedSong?.id).toBe('a');
    expect(queued()).toEqual(['b']);
  });

  it('starts with the singers it has at "Try again", wherever it is in the queue', async () => {
    await next();
    await answer('a', 'fail');
    act(() => {
      host.toggleQueueParticipant('q-a', 'cid', { name: 'cid' });
      host.moveItem(0, 1);
    });
    await tryAgain();
    await answer('a', 'found');
    expect(host.activeParticipants?.map((p) => p.name)).toEqual(['singer a', 'cid']);
    expect(queued()).toEqual(['b']);
  });

  it('does not start a second time when "Try again" comes after "next"', async () => {
    await next();
    await answer('a', 'fail');
    await next();
    await answer('a', 'found');
    await tryAgain();
    expect(getSongById).toHaveBeenCalledTimes(2);
    expect(queued()).toEqual(['b']);
  });

  it('does not come back when a newer pick replaced it', async () => {
    await next();
    await act(async () => void host.handleSelectSong(entry('c').song, true));
    await answer('a', 'fail');
    await answer('c', 'found');
    expect(host.selectedSong?.id).toBe('c');
    expect(queued()).toEqual(['b']);
    expect(notify).not.toHaveBeenCalled();
  });

  it('puts nothing in the queue when a song picked by hand fails', async () => {
    await act(async () => void host.handleSelectSong(entry('c').song, true));
    await answer('c', 'fail');
    expect(notify).toHaveBeenCalledOnce();
    expect(queued()).toEqual(['a', 'b']);
  });

  it('comes back after the host left Melodiq, without undoing what changed since', async () => {
    await next();
    const { fail } = answers.a;
    leave();
    leave = openMelodiq();
    act(() => host.addToQueue(entry('c').song));
    await act(async () => fail());
    expect(stored()).toEqual(['a', 'b', 'c']);
    expect(notify).not.toHaveBeenCalled();
  });
});
