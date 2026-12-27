// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadCompanionMedia, requestMediaKey } from './tvMedia';

const URL_OF_CLIP = 'http://server/media?path=%2Fsongs%2Fclip.mp4&token=t';
const answer = (make: () => Response | Promise<Response>) =>
  vi.stubGlobal('fetch', async () => make());
let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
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
});
