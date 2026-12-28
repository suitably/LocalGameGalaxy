// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchServerSongDetails, SONG_DETAILS_TIMEOUT_MS } from './serverSongsProvider';

const server = vi.fn<typeof fetch>();
const json = (status: number, body: unknown) => async () =>
  new Response(JSON.stringify(body), { status });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', server);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('fetchServerSongDetails (#2209)', () => {
  it('gives up on a server that does not answer', async () => {
    server.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
    );
    const settled = vi.fn();
    fetchServerSongDetails('s1').then(settled, settled);
    await vi.advanceTimersByTimeAsync(SONG_DETAILS_TIMEOUT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledWith(new Error('API Request Timeout'));
  });

  it('tells a server that failed from one that has no such song', async () => {
    server.mockImplementation(json(500, { error: 'disk' }));
    await expect(fetchServerSongDetails('s1')).rejects.toThrow('disk');
    server.mockImplementation(json(404, { error: 'Song not found' }));
    await expect(fetchServerSongDetails('s1')).resolves.toBeUndefined();
    server.mockImplementation(json(200, { id: 's1', title: 'One' }));
    await expect(fetchServerSongDetails('s1')).resolves.toMatchObject({ source: 'server' });
  });
});
