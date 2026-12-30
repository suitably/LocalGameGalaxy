import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SILENCE_LIMIT_MS } from '../../../lib/companion/companionRequest';
import { silentServer, tricklingServer } from '../../../lib/companion/testing/silentServer';
import { decodeToWavUrl, exactSeekUrl } from './exactSeekUrl';

const URL_OF_SONG = 'http://server/media?path=%2Fsong.mp3';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([
  ['never answers', silentServer()],
  ['stops in the middle', tricklingServer([new Uint8Array(100)], 0, false)],
])('gives up on a server that %s (#2290)', async (_name, server) => {
  vi.stubGlobal('fetch', server);
  vi.stubGlobal('window', { AudioContext: class {} });
  const both = [exactSeekUrl(URL_OF_SONG), decodeToWavUrl(URL_OF_SONG)].map((url) =>
    expect(url).rejects.toThrow('API Request Timeout'),
  );
  await vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS + 1);
  await Promise.all(both);
});

it('reads only the start of the file, however slowly it comes', async () => {
  const piece = new Uint8Array(30_000);
  // more than the start, and then silence: what is left must not be waited for
  vi.stubGlobal('fetch', tricklingServer([piece, piece, piece], SILENCE_LIMIT_MS * 0.75, false));
  const url = exactSeekUrl(URL_OF_SONG);
  await vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS * 2.25);
  await expect(url).resolves.toBeNull();
});
