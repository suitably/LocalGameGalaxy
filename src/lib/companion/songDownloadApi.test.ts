import { afterEach, describe, expect, it, vi } from 'vitest';
import { shortDownloadError, startSongDownload } from './songDownloadApi';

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

describe('shortDownloadError', () => {
  it('keeps the readable part of an error', () => {
    const raw = 'yt-dlp exit 1: WARNING: old version\nERROR: [youtube] dQw4: Video unavailable\n';
    expect(shortDownloadError(raw)).toBe('Video unavailable');
    expect(shortDownloadError('ERROR: Unable to download webpage')).toBe(
      'Unable to download webpage',
    );
    expect(shortDownloadError('Restart the server.')).toBe('Restart the server.');
    expect(shortDownloadError(null)).toBe('');
    expect(shortDownloadError('x'.repeat(300))).toHaveLength(120);
  });
});
