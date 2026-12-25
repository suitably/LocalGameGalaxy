// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotifyContext, type Notify } from '../../../hooks/notifyContextCore';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { melodiqFetch } from '../api/melodiqFetch';
import { WebRTCMockProvider } from '../audio/WebRTCContext';
import type { Song, SongMeta } from '../db';
import { decideQueueAdvance } from './miniPlayerNext';
import { QueueProvider } from './QueueProvider';
import { useQueue, type QueueItem } from './queueContext';
import type { DownloadJob } from './useDownloads';
import { useMelodiqPlayback } from './useMelodiqPlayback';

vi.mock('../api/melodiqFetch', () => ({ melodiqFetch: vi.fn() }));
// TV, phones and microphones: not part of this test
vi.mock('./useMelodiqGlobalEvents', () => ({ useMelodiqGlobalEvents: () => {} }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const download = (jobId: string): SongMeta => ({
  id: `dl-${jobId}`,
  title: `Title ${jobId}`,
  artist: 'Artist',
  usdbId: 7,
  isDownloading: true,
  jobId,
});
const ready: SongMeta = { id: 'ready', title: 'Ready', artist: 'Artist' };
const entry = (song: SongMeta): QueueItem => ({ id: `q-${song.id}`, song, addedAt: 1 });
const job = (jobId: string, over: Partial<DownloadJob> = {}): DownloadJob => ({
  jobId,
  title: `Title ${jobId}`,
  artist: 'Artist',
  status: 'running',
  progress: 0,
  error: null,
  log: [],
  ...over,
});
const failed = (jobId: string) =>
  job(jobId, { status: 'error', error: 'yt-dlp exit 1: ERROR: [youtube] abc: Video unavailable' });

const notify = vi.fn<Notify>();
const retryDownload = vi.fn();
const setCurrentView = vi.fn();
const sendRemoteCommand = vi.fn();
const refreshSongs = vi.fn(async () => library);
const unused = () => {};

type Playback = ReturnType<typeof useMelodiqPlayback> & ReturnType<typeof useQueue>;
let host: Playback;

function Host({ jobs, isTVConnected }: { jobs: DownloadJob[]; isTVConnected: boolean }) {
  const queue = useQueue();
  const playback = useMelodiqPlayback({
    ...queue,
    isClient: false,
    clientRole: null,
    isTVConnected,
    getSongById: async (id) => (id === ready.id ? (ready as Song) : undefined),
    playSongOnTV: async () => true,
    sendRemoteCommand,
    setFeedbackMessage: unused,
    setCurrentView,
    jobs,
    refreshSongs,
    retryDownload,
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

/** The server: its library and the ids of the jobs it knows. */
let library: SongMeta[] = [];
let knownJobs: string[] = [];
let cleanup = () => {};

/** Renders the host with a stored queue; the result reports a new job list, as each poll does. */
async function startHost(queue: SongMeta[], isTVConnected = false) {
  storage.setJson(STORAGE_KEYS.QUEUE, queue.map(entry));
  const root = createRoot(document.createElement('div'));
  const poll = async (jobs: DownloadJob[], waitMs = 1100) => {
    await act(async () => {
      root.render(
        <MemoryRouter>
          <NotifyContext.Provider value={notify}>
            <WebRTCMockProvider>
              <QueueProvider>
                <Host jobs={[...jobs]} isTVConnected={isTVConnected} />
              </QueueProvider>
            </WebRTCMockProvider>
          </NotifyContext.Provider>
        </MemoryRouter>,
      );
    });
    // the wait for the server's scan
    await act(async () => vi.advanceTimersByTimeAsync(waitMs));
  };
  cleanup = () => act(() => root.unmount());
  await poll([]);
  return poll;
}

const queued = () => host.queue.map((item) => item.song.id);

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  library = [];
  knownJobs = ['j1', 'j2'];
  vi.mocked(melodiqFetch).mockImplementation(async (path: string) => {
    const id = path.replace('/api/usdb/status/', '');
    if (knownJobs.includes(id)) return { status: 'running' };
    throw new Error('Job not found');
  });
});
afterEach(() => {
  cleanup();
  storage.remove(STORAGE_KEYS.QUEUE);
  storage.remove(STORAGE_KEYS.NOW_PLAYING);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a failed download (#1297)', () => {
  it('leaves the queue, so the ready song behind it can start', async () => {
    const poll = await startHost([download('j1'), ready]);
    await poll([job('j1')]);
    expect(decideQueueAdvance(host.queue, { waitForDownload: true })).toBe('wait');

    await poll([failed('j1')]);

    expect(queued()).toEqual(['ready']);
    expect(decideQueueAdvance(host.queue, { waitForDownload: true })).toBe('play');
  });

  it('is reported once, with the reason and a retry', async () => {
    const poll = await startHost([download('j1')]);
    await poll([failed('j1')]);
    await poll([failed('j1')]);

    expect(queued()).toEqual([]);
    expect(notify).toHaveBeenCalledTimes(1);
    const [, severity, action] = notify.mock.calls[0];
    expect(severity).toBe('error');
    action?.onClick();
    expect(retryDownload).toHaveBeenCalledWith({
      usdbId: '7',
      title: 'Title j1',
      artist: 'Artist',
    });
  });

  it('on the wait screen gives way to the next song that can play', async () => {
    const poll = await startHost([download('j2'), ready]);
    await act(async () => void (await host.handleSelectSong(download('j1'), true)));
    expect(setCurrentView).toHaveBeenLastCalledWith('DownloadWait');

    await poll([failed('j1'), failed('j2')]);

    expect(host.selectedSong?.id).toBe('ready');
    expect(host.nowPlaying?.id).toBe('ready');
    expect(queued()).toEqual([]);
    expect(setCurrentView).toHaveBeenLastCalledWith('Session');
  });

  it('on the wait screen with an empty queue leads back to the library and frees the TV', async () => {
    const poll = await startHost([], true);
    await act(async () => void (await host.handleSelectSong(download('j1'), true)));

    await poll([failed('j1')]);

    expect(host.selectedSong).toBeNull();
    expect(host.remoteSong).toBeNull();
    expect(host.nowPlaying).toBeNull();
    expect(setCurrentView).toHaveBeenLastCalledWith('Home');
    expect(sendRemoteCommand).toHaveBeenLastCalledWith({ command: 'NEXT' });
  });
});

describe('a download the server no longer knows (#1297)', () => {
  it('leaves the queue', async () => {
    knownJobs = [];
    const poll = await startHost([download('j1'), ready]);
    await poll([]);
    expect(queued()).toEqual(['ready']);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('is swapped for the song when that is in the library', async () => {
    knownJobs = [];
    library = [{ ...ready, id: 'real', title: 'title J1' }];
    const poll = await startHost([download('j1')]);
    await poll([]);
    expect(queued()).toEqual(['real']);
    expect(notify).not.toHaveBeenCalled();
  });

  it('stays when only the job list is older than the download, or the server is away', async () => {
    const poll = await startHost([download('j1')]);
    await poll([]);
    vi.mocked(melodiqFetch).mockRejectedValue(new Error('Failed to fetch'));
    await poll([]);
    expect(queued()).toEqual(['dl-j1']);
    expect(notify).not.toHaveBeenCalled();
  });
});

describe('a finished download', () => {
  it('is swapped for its library song, by id even when the title differs', async () => {
    library = [{ ...ready, id: 'real', title: 'Title j1 (Official)' }];
    const poll = await startHost([download('j1')]);
    await poll([job('j1', { status: 'done', songId: 'real' })]);
    expect(queued()).toEqual(['real']);
  });

  it('without a library song starts only one next song when several checks end together', async () => {
    const poll = await startHost([ready, { ...ready, id: 'second' }]);
    await act(async () => void (await host.handleSelectSong(download('j1'), true)));
    const done = [job('j1', { status: 'done' })];
    for (let i = 0; i < 3; i++) await poll(done);
    // a second job list before the first check is through, as with a slow library
    await poll(done, 0);
    await poll(done);
    expect(host.selectedSong?.id).toBe('ready');
    expect(queued()).toEqual(['second']);
  });

  it('asks the server for the library only through the reload (#1447)', async () => {
    library = [{ ...ready, id: 'real', title: 'title J1' }];
    const poll = await startHost([download('j1')]);
    await poll([{ ...job('j1'), status: 'done' }]);
    await act(() => vi.advanceTimersByTimeAsync(1100));
    expect(queued()).toEqual(['real']);
    expect(vi.mocked(melodiqFetch).mock.calls.map(([path]) => path)).not.toContain('/api/songs');
  });

  it('leaves the queue when its song never shows up in the library', async () => {
    const poll = await startHost([download('j1'), ready]);
    for (let i = 0; i < 3; i++) await poll([job('j1', { status: 'done' })]);
    expect(queued()).toEqual(['dl-j1', 'ready']);
    await poll([job('j1', { status: 'done' })]);
    expect(queued()).toEqual(['ready']);
    expect(notify).toHaveBeenCalledTimes(1);
  });
});
