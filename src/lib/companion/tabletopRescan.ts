/**
 * Lets the server read its Game Table folders again and waits for the end of it (#2272)
 * [ID: LIB-TABLETOP-RESCAN]
 */
import { companionRequest } from './companionHttp';
import { CompanionRequestError } from './companionRequest';

/** Enough for a big folder on a slow disk; after it the caller shows what the server has so far. */
export const RESCAN_LIMIT_MS = 120_000;
const POLL_MS = 500;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function isServerScanning(signal?: AbortSignal): Promise<boolean> {
  const status = await companionRequest<{ scanning?: boolean } | null>('/api/tabletop/status', {
    signal,
  });
  return status?.scanning === true;
}

/** False when a server from before #2272 refuses because it is scanning already. */
async function askForScan(signal?: AbortSignal): Promise<boolean> {
  try {
    await companionRequest('/api/tabletop/games/refresh', { method: 'POST', signal });
    return true;
  } catch (err) {
    if (signal?.aborted) throw err;
    if (err instanceof CompanionRequestError) {
      if (err.status === 409) return false;
      throw err;
    }
    // The server answers when the scan is done, which may take longer than a request may
    if (await isServerScanning(signal).catch(() => false)) return true;
    throw err;
  }
}

/**
 * Resolves when the server's list holds what was in its folders at the time of the call, or after
 * `RESCAN_LIMIT_MS`; rejects when no scan could be started or its end is unknown. Servers from before
 * #2272 answer at once, so the end of the scan is always read from their status.
 */
export async function rescanTabletopGames(signal?: AbortSignal): Promise<void> {
  const deadline = Date.now() + RESCAN_LIMIT_MS;
  const scanEnd = async () => {
    while ((await isServerScanning(signal)) && Date.now() < deadline) {
      await pause(POLL_MS);
      signal?.throwIfAborted();
    }
  };
  if (!(await askForScan(signal))) {
    // The running scan may have passed the new game already
    await scanEnd();
    await askForScan(signal);
  }
  await scanEnd();
}
