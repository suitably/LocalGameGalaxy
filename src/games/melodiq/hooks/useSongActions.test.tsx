// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CompanionRequestError } from '../../../lib/companion/companionRequest';
import { melodiqFetch } from '../api/melodiqFetch';
import type { SongMeta } from '../db';
import { useDownloads, type DownloadJob } from './useDownloads';
import { useSongActions } from './useSongActions';

vi.mock('../api/melodiqFetch', () => ({ melodiqFetch: vi.fn() }));
vi.mock('./useDownloads', () => ({ useDownloads: vi.fn() }));
const createPlaylist = vi.hoisted(() => vi.fn());
vi.mock('./usePlaylists', () => ({
  usePlaylists: () => ({ playlists: [], createPlaylist, addSongToPlaylist: vi.fn() }),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const song: SongMeta = {
  id: 'song-1',
  title: 'Song',
  artist: 'Band',
  txtPath: '/music/Band - Song/s.txt',
  audio: '/media?path=%2Fmusic%2FBand%20-%20Song%2Fs.mp3&token=abc',
  hasSeparation: true,
};
const job = (over: Partial<DownloadJob>): DownloadJob => ({
  jobId: 'j',
  songId: song.id,
  status: 'running',
  progress: 10,
  error: null,
  log: [],
  ...over,
});

const setFeedbackMessage = vi.fn();
let actions: ReturnType<typeof useSongActions>;
function Host() {
  const result = useSongActions({
    song,
    handleSelectSong: vi.fn(),
    addNext: vi.fn(),
    addToQueue: vi.fn(),
    refreshSongs: vi.fn(),
    setFeedbackMessage,
    setQueueDialogOpen: vi.fn(),
  });
  useEffect(() => {
    actions = result;
  });
  return null;
}
const render = (jobs: DownloadJob[]) => {
  vi.mocked(useDownloads).mockReturnValue({ jobs });
  act(() => createRoot(document.createElement('div')).render(<Host />));
};

it('says that a playlist was created only when it was stored (#1340)', async () => {
  render([]);
  act(() => {
    actions.setCreatePlaylistDialogOpen(true);
    actions.setNewPlaylistName('Party');
  });
  setFeedbackMessage.mockClear();
  createPlaylist.mockResolvedValueOnce('');
  await act(() => actions.handleCreatePlaylistSubmit());
  expect(setFeedbackMessage).not.toHaveBeenCalled();
  expect(actions.createPlaylistDialogOpen).toBe(true);
  expect(actions.newPlaylistName).toBe('Party');
  createPlaylist.mockResolvedValueOnce('id');
  await act(() => actions.handleCreatePlaylistSubmit());
  expect(setFeedbackMessage).toHaveBeenCalledWith('melodiq.playlist_created');
  expect(actions.createPlaylistDialogOpen).toBe(false);
});

describe('useSongActions: change video (#1299)', () => {
  beforeEach(() => {
    // a returned mock would run as the cleanup
    vi.mocked(melodiqFetch)
      .mockReset()
      .mockResolvedValue({ jobIds: ['j'] });
  });

  it('names the song and leaves folder and audio file to the server', async () => {
    render([]);
    await act(() => actions.handleChangeVideoUrl('https://youtu.be/x', true));
    const [url, init] = vi.mocked(melodiqFetch).mock.calls[0];
    expect(url).toBe('/api/usdb/download');
    expect(JSON.parse(String(init?.body))).toEqual([
      {
        songId: 'song-1',
        artist: 'Band',
        title: 'Song',
        videoMode: 'mp4',
        youtubeUrl: 'https://youtu.be/x',
        skipAudio: true,
      },
    ]);
  });

  it('says so when the server refuses the download', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(melodiqFetch).mockRejectedValue(new Error('No valid jobs provided'));
    render([]);
    await act(() => actions.handleChangeVideoUrl('https://youtu.be/x', true));
    expect(setFeedbackMessage).toHaveBeenCalledWith('melodiq.video_download_error');
    log.mockRestore();
  });

  it('names the reason of the server for a link it does not accept (#2192)', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(melodiqFetch).mockRejectedValue(new CompanionRequestError(400, 'Not a video'));
    render([]);
    await act(() => actions.handleChangeVideoUrl('https://vimeo.com/1', true));
    expect(setFeedbackMessage).toHaveBeenCalledWith('server.error.rejected (Not a video)');
    log.mockRestore();
  });

  it('a video download of the song does not hide its running separation', () => {
    render([job({ videoMode: 'mp4' }), job({ jobId: 's', type: 'separate' })]);
    expect(actions.isSeparating).toBe(true);
    expect(actions.canSync).toBe(false);
  });
});

describe('useSongActions: separator jobs (#2144)', () => {
  it.each([
    [new CompanionRequestError(403, 'Missing scope'), 'server.error.denied (Missing scope)'],
    [new TypeError('Failed to fetch'), 'server.error.offline'],
    [new Error('boom'), 'melodiq.separate_vocals_error'],
  ])('says in the app language why none started: %s', async (failure, text) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(melodiqFetch).mockReset().mockRejectedValue(failure);
    render([]);
    await act(() => actions.executeSeparateVocals());
    expect(setFeedbackMessage).toHaveBeenLastCalledWith(text);
    log.mockRestore();
  });
});

describe('useSongActions: delete song (#1721)', () => {
  it('says so when the server refuses, and keeps the question open', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(melodiqFetch).mockReset().mockRejectedValue(new Error('Forbidden'));
    render([]);
    act(() => actions.handleDeleteSong());
    setFeedbackMessage.mockClear();
    await act(() => actions.executeDeleteSong());
    expect(setFeedbackMessage).toHaveBeenCalledWith('melodiq.song_delete_error');
    expect(actions.confirmDeleteOpen).toBe(true);
    log.mockRestore();
  });
});
