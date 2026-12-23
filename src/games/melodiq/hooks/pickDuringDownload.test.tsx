// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { WebRTCMockProvider } from '../audio/WebRTCContext';
import type { Song, SongMeta } from '../db';
import type { useDownloadSync } from './useDownloadSync';
import { useMelodiqPlayback } from './useMelodiqPlayback';

// The download check only reports here; TV, phones and microphones are not part of this test
const downloads = vi.hoisted(() => ({ finished: (_song: Song): void => {} }));
vi.mock('./useDownloadSync', () => ({
  useDownloadSync: (args: Parameters<typeof useDownloadSync>[0]) => {
    downloads.finished = args.onCurrentSongDownloaded as (song: Song) => void;
  },
}));
vi.mock('./useFailedDownloads', () => ({ useFailedDownloads: () => () => {} }));
vi.mock('./useMelodiqGlobalEvents', () => ({ useMelodiqGlobalEvents: () => {} }));
vi.mock('./usePhoneQueueRoom', () => ({ useQueueRequestSender: () => () => true }));
vi.mock('./useSongRequestFeedback', () => ({ useSongRequestFeedback: () => () => {} }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const awaited: SongMeta = { id: 'dl', title: 'Awaited', artist: 'A', isDownloading: true };
const picked = { id: 'picked', title: 'Picked', artist: 'A' } as Song;
const noop = () => {};
const playSongOnTV = vi.fn(async () => true);
let find: (song: Song | undefined) => void = noop;
let host: ReturnType<typeof useMelodiqPlayback>;

function Host() {
  const playback = useMelodiqPlayback({
    isClient: false,
    clientRole: null,
    isTVConnected: true,
    getSongById: () => new Promise((resolve) => (find = resolve)),
    addToQueue: noop,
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
    popNext: () => null,
    retryDownload: noop,
  });
  useEffect(() => {
    host = playback;
  });
  return null;
}

it('a finished download does not replace a song picked meanwhile (#1301)', async () => {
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
  await act(async () => void host.handleSelectSong(awaited, true));
  await act(async () => find(undefined));
  expect(host.selectedSong?.id).toBe('dl');

  await act(async () => void host.handleSelectSong(picked, true));
  await act(async () => downloads.finished({ ...picked, id: 'downloaded' }));
  expect(playSongOnTV).not.toHaveBeenCalled();

  await act(async () => find(picked));
  expect(playSongOnTV).toHaveBeenCalledTimes(1);
  expect(host.selectedSong?.id).toBe('picked');
  act(() => root.unmount());
});
