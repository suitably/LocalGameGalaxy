// @vitest-environment happy-dom
import { act, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Notify } from '../../../hooks/notifyContextCore';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import type { Song, SongMeta } from '../db';
import { useStartingSong } from './startingSongStore';
import { useSongSelection } from './useSongSelection';

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('./usePhoneQueueRoom', () => ({ useQueueRequestSender: () => () => true }));
vi.mock('./useSongRequestFeedback', () => ({ useSongRequestFeedback: () => () => {} }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const noop = () => {};

/** An answer of the server the test gives, or fails, itself. */
function deferred<T>() {
  let resolve: (value: T) => void = noop;
  let reject: (reason: Error) => void = noop;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

const meta = (id: string, over: Partial<SongMeta> = {}): SongMeta => ({
  id,
  title: `Title ${id}`,
  artist: 'Artist',
  ...over,
});

let lookups: Record<string, Promise<Song | undefined>>;
let restoredSong: SongMeta | null = null;
const notify = vi.fn<Notify>();
const setRestoredSong = vi.fn();
const setCurrentView = vi.fn();
let host: ReturnType<typeof useSongSelection> & {
  selectedSong: Song | SongMeta | null;
  startingSong: SongMeta | null;
};

function Host({ isTVConnected }: { isTVConnected: boolean }) {
  const [selectedSong, setSelectedSong] = useState<Song | SongMeta | null>(null);
  const startingSong = useStartingSong();
  const selection = useSongSelection({
    isClient: false,
    clientRole: null,
    isTVConnected,
    selectedSong,
    remoteSong: null,
    restoredSong,
    getSongById: (id) => lookups[id],
    playSongOnTV: async () => true,
    setFeedbackMessage: notify,
    setRestoredSong,
    setSelectedSong,
    setCurrentView,
    addToQueue: noop,
    takeFromQueue: () => null,
    returnToQueue: noop,
    setNowPlaying: noop,
    sendRemoteCommand: noop,
    setSessionInstanceId: noop,
    setRemoteSong: noop,
    setActiveParticipants: noop,
  });
  useEffect(() => {
    host = { ...selection, selectedSong, startingSong };
  });
  return null;
}

let cleanup = noop;
let rerender = noop;
function startHost(isTVConnected: boolean) {
  const root = createRoot(document.createElement('div'));
  rerender = () => act(() => root.render(<Host isTVConnected={isTVConnected} />));
  rerender();
  cleanup = () => act(() => root.unmount());
}

describe('a song that takes long to start (#2209)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    restoredSong = null;
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(noop);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
  const pass = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
  const pick = (id: string) => act(async () => void host.handleSelectSong(meta(id)));

  it.each([false, true])('is marked until it is there (TV: %s)', async (isTVConnected) => {
    const a = deferred<Song | undefined>();
    lookups = { a: a.promise };
    startHost(isTVConnected);
    await pick('a');
    await pass(299);
    expect(host.startingSong).toBeNull();
    await pass(1);
    expect(host.startingSong?.id).toBe('a');

    a.resolve(meta('a') as Song);
    await pass(0);
    expect(host.startingSong).toBeNull();
    expect(host.selectedSong?.id).toBe('a');
    expect(notify).not.toHaveBeenCalled();
  });

  it('shows no mark for a quick start', async () => {
    lookups = { a: Promise.resolve(meta('a') as Song) };
    startHost(false);
    await pick('a');
    await pass(1000);
    expect(host.startingSong).toBeNull();
  });

  it.each([false, true])('says that it failed and tries again (TV: %s)', async (isTVConnected) => {
    const a = deferred<Song | undefined>();
    lookups = { a: a.promise };
    startHost(isTVConnected);
    await pick('a');
    await pass(500);
    a.reject(new Error('API Request Timeout'));
    await pass(0);
    expect(host.startingSong).toBeNull();
    expect(host.isStartingSong()).toBe(false);
    expect(notify).toHaveBeenCalledExactlyOnceWith(
      'melodiq.song_load_failed',
      'error',
      expect.objectContaining({ label: 'melodiq.song_load_retry' }),
    );

    lookups = { a: Promise.resolve(meta('a') as Song) };
    await act(async () => notify.mock.calls[0][2]?.onClick());
    expect(host.selectedSong?.id).toBe('a');
  });

  it('hands the mark to a newer pick, and its own failure is no news', async () => {
    const [a, b] = [deferred<Song | undefined>(), deferred<Song | undefined>()];
    lookups = { a: a.promise, b: b.promise };
    startHost(false);
    await pick('a');
    await pass(300);
    await pick('b');
    expect(host.startingSong).toBeNull();
    await pass(300);
    a.reject(new Error('API Request Timeout'));
    await pass(0);
    expect(host.startingSong?.id).toBe('b');
    expect(notify).not.toHaveBeenCalled();
    b.resolve(meta('b') as Song);
    await pass(0);
  });

  it('keeps the mark on screen at a second tap on the same song', async () => {
    const a = deferred<Song | undefined>();
    lookups = { a: a.promise };
    startHost(false);
    await pick('a');
    await pass(300);
    await pick('a');
    expect(host.startingSong?.id).toBe('a');
    a.resolve(meta('a') as Song);
    await pass(0);
    expect(host.startingSong).toBeNull();
  });

  it('gives a song from before a reload back to the mini player', async () => {
    restoredSong = meta('a');
    lookups = { a: Promise.reject(new Error('API Request Timeout')) };
    startHost(false);
    await pick('a');
    expect(setRestoredSong.mock.calls).toEqual([[null], [meta('a')]]);
  });

  it('gives it back after a second tap too', async () => {
    restoredSong = meta('r');
    const a = deferred<Song | undefined>();
    lookups = { a: a.promise };
    startHost(false);
    await pick('a');
    restoredSong = null;
    rerender();
    await pick('a');
    a.reject(new Error('API Request Timeout'));
    await pass(0);
    expect(setRestoredSong).toHaveBeenLastCalledWith(meta('r'));
  });

  it('does not bring back a song that was resumed since, from a list with an old handler', async () => {
    restoredSong = meta('r');
    lookups = { a: Promise.reject(new Error('API Request Timeout')) };
    startHost(false);
    const { handleSelectSong } = host;
    restoredSong = null;
    rerender();
    await act(async () => void handleSelectSong(meta('a')));
    expect(notify).toHaveBeenCalledOnce();
    expect(setRestoredSong).not.toHaveBeenCalled();
  });

  it('does not try again once the host left Melodiq', async () => {
    lookups = { a: Promise.reject(new Error('API Request Timeout')) };
    startHost(false);
    await pick('a');
    cleanup();
    cleanup = noop;
    storage.remove(STORAGE_KEYS.CURRENT_SONG_PARTICIPANTS);
    await act(async () => notify.mock.calls[0][2]?.onClick());
    expect(storage.getJson(STORAGE_KEYS.CURRENT_SONG_PARTICIPANTS, null)).toBeNull();
  });

  it('says nothing once the host left Melodiq', async () => {
    const a = deferred<Song | undefined>();
    lookups = { a: a.promise };
    startHost(false);
    await pick('a');
    cleanup();
    cleanup = noop;
    a.reject(new Error('API Request Timeout'));
    await pass(0);
    expect(notify).not.toHaveBeenCalled();
  });

  it('a running download still goes to the wait screen, a missing local file is just not there', async () => {
    const down = Promise.reject(new TypeError('Failed to fetch'));
    lookups = { dl: down, local: down };
    startHost(false);
    await act(async () => void host.handleSelectSong(meta('dl', { isDownloading: true })));
    expect(setCurrentView).toHaveBeenLastCalledWith('DownloadWait');
    await act(async () => void host.handleSelectSong(meta('local', { source: 'local' }), true));
    expect(notify).toHaveBeenCalledExactlyOnceWith('melodiq.song_not_found');
  });
});
