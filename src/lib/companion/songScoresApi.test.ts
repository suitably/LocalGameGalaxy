// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { CompanionRequestError, SILENCE_LIMIT_MS } from './companionRequest';
import { fetchCompanionFile } from './songScoresApi';
import { silentServer } from './testing/silentServer';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const answer = (status: number, text = '') =>
  vi.stubGlobal('fetch', () => Promise.resolve(new Response(text, { status })));

// `serveMedia` on the server: 403 "Access Denied or File Not Found", 401 for the key
it.each([
  [403, 404],
  [404, 404],
  [401, 401],
  [500, 500],
])('a song file answered with %i fails as a refused request with %i', async (sent, status) => {
  answer(sent, 'Access Denied or File Not Found');
  const error = await fetchCompanionFile('/media?path=x').catch((e: unknown) => e);
  expect(error).toBeInstanceOf(CompanionRequestError);
  expect(error).toMatchObject({ status, reason: undefined, message: `HTTP ${sent}` });
});

it('gives the bytes of a song file', async () => {
  answer(200, 'abc');
  expect((await fetchCompanionFile('/media?path=x')).byteLength).toBe(3);
});

it('gives up on a file the server never sends (#2290)', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', silentServer());
  const failed = expect(fetchCompanionFile('/media?path=x')).rejects.toThrow('API Request Timeout');
  await vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS);
  await failed;
});
