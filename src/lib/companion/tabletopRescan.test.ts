import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { companionRequest } from './companionHttp';
import { CompanionRequestError } from './companionRequest';
import { RESCAN_LIMIT_MS, rescanTabletopGames } from './tabletopRescan';

vi.mock('./companionHttp', () => ({ companionRequest: vi.fn() }));

const SCAN_MS = 1_200;
/** A server from before #2272: it answers at once, and with 409 while it scans. */
let scanEnds = 0;
let scans = 0;
let onPost: () => unknown;
let onStatus: () => unknown;
const scanning = () => Date.now() < scanEnds;
const startScan = (ms = SCAN_MS) => {
  scans += 1;
  scanEnds = Date.now() + ms;
};

beforeEach(() => {
  vi.useFakeTimers();
  scanEnds = 0;
  scans = 0;
  onPost = () => {
    if (scanning()) throw new CompanionRequestError(409, 'Scan already in progress');
    startScan();
  };
  onStatus = () => ({ scanning: scanning() });
  vi.mocked(companionRequest).mockImplementation(async (path, init) => {
    init?.signal?.throwIfAborted();
    return (path === '/api/tabletop/status' ? onStatus() : onPost()) as never;
  });
});
afterEach(() => vi.useRealTimers());

/** Runs to the end; what it ended with and how long it took. */
async function finish(done: Promise<void>) {
  const start = Date.now();
  const result = done.then(
    () => ({ error: undefined, ms: Date.now() - start }),
    (error: unknown) => ({ error, ms: Date.now() - start }),
  );
  await vi.runAllTimersAsync();
  return result;
}

it('waits for the end of the scan', async () => {
  const { error, ms } = await finish(rescanTabletopGames());
  expect(error).toBeUndefined();
  expect(ms).toBeGreaterThanOrEqual(SCAN_MS);
});

it('asks again after a scan that was already running: it may have missed the new game', async () => {
  startScan();
  const { error, ms } = await finish(rescanTabletopGames());
  expect(error).toBeUndefined();
  expect(scans).toBe(2);
  expect(ms).toBeGreaterThanOrEqual(2 * SCAN_MS);
});

it('goes on waiting when the scan takes longer than a request may', async () => {
  onPost = () => {
    startScan();
    throw new Error('API Request Timeout');
  };
  const { error, ms } = await finish(rescanTabletopGames());
  expect(error).toBeUndefined();
  expect(ms).toBeGreaterThanOrEqual(SCAN_MS);
});

it('stops waiting at the limit', async () => {
  onPost = () => startScan(10 * RESCAN_LIMIT_MS);
  const { error, ms } = await finish(rescanTabletopGames());
  expect(error).toBeUndefined();
  expect(ms).toBeLessThan(RESCAN_LIMIT_MS + 1_000);
});

it.each([new CompanionRequestError(401, 'Invalid token'), new TypeError('Failed to fetch')])(
  'reports a request that started no scan: %s',
  async (failure) => {
    onPost = () => {
      throw failure;
    };
    expect((await finish(rescanTabletopGames())).error).toBe(failure);
  },
);

it('ends when nobody waits any more', async () => {
  const controller = new AbortController();
  const done = finish(rescanTabletopGames(controller.signal));
  controller.abort();
  const { error, ms } = await done;
  expect(error).toBe(controller.signal.reason);
  expect(ms).toBeLessThan(SCAN_MS);
});
