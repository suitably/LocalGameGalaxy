// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SILENCE_LIMIT_MS } from '../../../lib/companion/companionRequest';
import {
  silentServer,
  slowServer,
  tricklingServer,
} from '../../../lib/companion/testing/silentServer';
import { loadCompanionMedia, requestMediaKey } from './tvMedia';

const URL_OF_CLIP = 'http://server/media?path=%2Fsongs%2Fclip.mp4&token=t';
const answer = (make: () => Response | Promise<Response>) =>
  vi.stubGlobal('fetch', async () => make());
let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  warn.mockRestore();
});

describe('requestMediaKey (#2159)', () => {
  it('returns the key', async () => {
    answer(() => new Response('{"key":"media_1","expiresAt":1}'));
    expect(await requestMediaKey()).toBe('media_1');
  });

  it('has none from an older server, which is no fault', async () => {
    answer(() => new Response('404 Not Found', { status: 404 }));
    expect(await requestMediaKey()).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it.each<[string, () => Response | Promise<Response>]>([
    ['refuses', () => new Response('{"error":"Unauthorized"}', { status: 401 })],
    ['cannot be reached', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('has none and says so when the server %s', async (_name, make) => {
    answer(make);
    expect(await requestMediaKey()).toBeNull();
    expect(warn).toHaveBeenCalled();
  });

  it.each(['null', '{}', '{"key":""}', '{"key":7}', '<html>'])('has none in %s', async (body) => {
    answer(() => new Response(body));
    expect(await requestMediaKey()).toBeNull();
  });
});

describe('loadCompanionMedia', () => {
  it('is a file with the name and type of the media', async () => {
    answer(() => new Response('abc', { headers: { 'content-type': 'video/mp4' } }));
    const file = await loadCompanionMedia(URL_OF_CLIP, 10);
    expect(file).toMatchObject({ name: 'clip.mp4', type: 'video/mp4', size: 3 });
  });

  it('does not load a video above the limit', async () => {
    answer(() => new Response('abc', { headers: { 'content-length': '11' } }));
    expect(await loadCompanionMedia(URL_OF_CLIP, 10)).toBeNull();
    expect((await loadCompanionMedia(URL_OF_CLIP))?.size).toBe(3);
  });

  it('goes on without a video that cannot be loaded, but not without the sound', async () => {
    answer(() => new Response('gone', { status: 404 }));
    expect(await loadCompanionMedia(URL_OF_CLIP, 10)).toBeNull();
    await expect(loadCompanionMedia(URL_OF_CLIP)).rejects.toThrow('HTTP 404');
  });

  it.each([
    ['never answers', silentServer()],
    ['stops in the middle', tricklingServer(['ab'], 0, false)],
  ])('gives up on a server that %s (#2290)', async (_name, server) => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', server);
    const sound = expect(loadCompanionMedia(URL_OF_CLIP)).rejects.toThrow('API Request Timeout');
    const video = expect(loadCompanionMedia(URL_OF_CLIP, 10)).resolves.toBeNull();
    await vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS + 1);
    await Promise.all([sound, video]);
  });

  it('waits for a file that comes in slowly', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', tricklingServer(['a', 'b', 'c'], SILENCE_LIMIT_MS * 0.75, true));
    const file = loadCompanionMedia(URL_OF_CLIP);
    await vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS * 3);
    expect((await file)?.size).toBe(3);
  });

  it('loads the files for several screens over a slow connection (#2290)', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', slowServer(SILENCE_LIMIT_MS * 0.75));
    const files = Promise.all(Array.from({ length: 10 }, () => loadCompanionMedia(URL_OF_CLIP)));
    files.catch(() => {});
    await vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS * 3);
    expect((await files).map((file) => file?.size)).toEqual(Array(10).fill(3));
  });
});
