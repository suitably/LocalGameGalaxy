import { afterEach, describe, expect, it, vi } from 'vitest';
import { startSongDownload } from './songDownloadApi';

describe('startSongDownload', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('queues an audio-only download that skips auto vocal separation (#941)', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ jobIds: ['job1'] })));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      startSongDownload({ artist: 'Band', title: 'Song', youtubeUrl: 'https://youtu.be/x' }),
    ).resolves.toBe('job1');

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/api\/usdb\/download$/);
    expect(JSON.parse(String(init.body))).toEqual([
      {
        artist: 'Band',
        title: 'Song',
        youtubeUrl: 'https://youtu.be/x',
        videoMode: 'none',
        autoSeparate: false,
      },
    ]);
  });
});
