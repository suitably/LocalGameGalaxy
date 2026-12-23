// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { melodiqFetch } from '../api/melodiqFetch';
import type { SongMeta } from '../db';
import { useDownloads, type DownloadJob } from './useDownloads';
import { useSongActions } from './useSongActions';

vi.mock('../api/melodiqFetch', () => ({ melodiqFetch: vi.fn() }));
vi.mock('./useDownloads', () => ({ useDownloads: vi.fn() }));
vi.mock('./usePlaylists', () => ({
  usePlaylists: () => ({ playlists: [], createPlaylist: vi.fn(), addSongToPlaylist: vi.fn() }),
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

  it('a video download of the song does not hide its running separation', () => {
    render([job({ videoMode: 'mp4' }), job({ jobId: 's', type: 'separate' })]);
    expect(actions.isSeparating).toBe(true);
    expect(actions.canSync).toBe(false);
  });
});
