/**
 * Lets the server read its Game Table folders again and waits for the end of its scans (#2272, #2300)
 * [ID: LIB-TABLETOP-RESCAN]
 */
import { companionRequest } from './companionHttp';
import { CompanionRequestError } from './companionRequest';

/** Enough for a big folder on a slow disk; after it the caller shows what the server has so far. */
export const RESCAN_LIMIT_MS = 120_000;
const POLL_MS = 500;

/** Shape of `GET /api/tabletop/status` (see server/src/plugins/tabletop/routes/games.ts). */
export interface TabletopStatusResponse {
  scanning?: boolean;
  gameCount?: number;
  publicUrl?: string | null;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const readStatus = (signal?: AbortSignal) =>
  companionRequest<TabletopStatusResponse | null>('/api/tabletop/status', { signal });

/**
 * The status once the server scans no more, or the one at `deadline`; rejects when the status cannot
 * be read or `signal` is aborted.
 */
export async function tabletopScanEnd(
  signal?: AbortSignal,
  deadline = Date.now() + RESCAN_LIMIT_MS,
): Promise<TabletopStatusResponse | null> {
  let status = await readStatus(signal);
  while (status?.scanning === true && Date.now() < deadline) {
    await pause(POLL_MS);
    signal?.throwIfAborted();
    status = await readStatus(signal);
  }
  return status;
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
    const status = await readStatus(signal).catch(() => null);
    if (status?.scanning === true) return true;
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
  if (!(await askForScan(signal))) {
    // The running scan may have passed the new game already
    await tabletopScanEnd(signal, deadline);
    await askForScan(signal);
  }
  await tabletopScanEnd(signal, deadline);
}
