// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebRTCMockProvider } from '../audio/WebRTCContext';
import type { Song, SongMeta } from '../db';
import type { FailedDownload } from '../logic/downloadPlaceholders';
import type { useDownloadSync } from './useDownloadSync';
import { useMelodiqPlayback } from './useMelodiqPlayback';

// The download check only reports here; TV, phones and microphones are not part of this test
const downloads = vi.hoisted(() => ({
  finished: (_song: Song): void => {},
  failed: (_failures: FailedDownload[]): void => {},
}));
const tvSong = vi.hoisted(() => ({ ended: (): void => {} }));
vi.mock('./useDownloadSync', () => ({
  useDownloadSync: (args: Parameters<typeof useDownloadSync>[0]) => {
    downloads.finished = args.onCurrentSongDownloaded as (song: Song) => void;
    downloads.failed = args.onDownloadsFailed;
  },
}));
vi.mock('./useFailedDownloads', () => ({ useFailedDownloads: () => () => {} }));
vi.mock('./useMelodiqGlobalEvents', () => ({
  useMelodiqGlobalEvents: (args: { advanceAfterTvSong: () => void }) => {
    tvSong.ended = args.advanceAfterTvSong;
  },
}));
vi.mock('./usePhoneQueueRoom', () => ({ useQueueRequestSender: () => () => true }));
vi.mock('./useSongRequestFeedback', () => ({ useSongRequestFeedback: () => () => {} }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const awaited: SongMeta = {
  id: 'dl',
  title: 'Awaited',
  artist: 'A',
  isDownloading: true,
  jobId: 'j1',
};
const picked = { id: 'picked', title: 'Picked', artist: 'A' } as Song;
const noop = () => {};
const playSongOnTV = vi.fn(async (_id: string) => true);
/** The queue holds a song that would start by itself. */
const popNext = vi.fn(() => ({ id: 'q1', song: { ...picked, id: 'queued' }, addedAt: 1 }));
let find: (song: Song | undefined) => void = noop;
let host: ReturnType<typeof useMelodiqPlayback>;

function Host() {
  const playback = useMelodiqPlayback({
    isClient: false,
    clientRole: null,
    isTVConnected: true,
    getSongById: () => new Promise((resolve) => (find = resolve)),
    addToQueue: noop,
    takeFromQueue: () => null,
    returnToQueue: () => {},
    setNowPlaying: noop,
    playSongOnTV,
    sendRemoteCommand: noop,
    setFeedbackMessage: noop,
    setCurrentView: noop,
    jobs: [],
    queue: [],
    refreshSongs: async () => {},
    replaceItem: noop,
    nowPlaying: null,
    songs: [],
    lastEvent: null,
    manager: null,
    currentView: 'Home',
    popNext,
    retryDownload: noop,
  });
  useEffect(() => {
    host = playback;
  });
  return null;
}

let cleanup = noop;
beforeEach(() => {
  vi.clearAllMocks();
  const root = createRoot(document.createElement('div'));
  act(() =>
    root.render(
      <MemoryRouter>
        <WebRTCMockProvider>
          <Host />
        </WebRTCMockProvider>
      </MemoryRouter>,
    ),
  );
  cleanup = () => act(() => root.unmount());
});
afterEach(() => cleanup());

/** The host waits for a download, then the user picks a song whose details are still missing. */
async function pickWhileWaiting() {
  await act(async () => void host.handleSelectSong(awaited, true));
  await act(async () => find(undefined));
  expect(host.selectedSong?.id).toBe('dl');
  await act(async () => void host.handleSelectSong(picked, true));
}
/** The picked song's details arrive: it is the only one that ever started. */
async function expectPickedStarts() {
  expect(playSongOnTV).not.toHaveBeenCalled();
  await act(async () => find(picked));
  expect(playSongOnTV.mock.calls.map(([id]) => id)).toEqual(['picked']);
  expect(host.selectedSong?.id).toBe('picked');
  expect(host.remoteSong?.id).toBe('picked');
  expect(popNext).not.toHaveBeenCalled();
}

describe('a picked song that is still starting is not replaced (#1301)', () => {
  it('by a finished download', async () => {
    await pickWhileWaiting();
    await act(async () => downloads.finished({ ...picked, id: 'downloaded' }));
    await expectPickedStarts();
  });

  it('by the queue when the awaited download fails', async () => {
    await pickWhileWaiting();
    await act(async () => downloads.failed([{ song: awaited, kind: 'lost' }]));
    expect(host.selectedSong).toBeNull();
    await expectPickedStarts();
  });

  it('by the queue when the autoplay delay after a TV song is over', async () => {
    await act(async () => void host.handleSelectSong(picked, true));
    await act(async () => tvSong.ended());
    await expectPickedStarts();
  });
});

it('without a pick the queue goes on after a TV song', async () => {
  await act(async () => tvSong.ended());
  expect(popNext).toHaveBeenCalledTimes(1);
});
