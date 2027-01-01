/**
 * Recovery from failed lazy chunk loads after a new deploy (old index, new chunk hashes).
 * One automatic reload per window; a repeated failure shows the "new version" message instead.
 * Without a connection nothing reloads: the browser's error page would replace the running app (#1718).
 */

import { sessionStorageSafe, STORAGE_KEYS } from './storage';

const CHUNK_ERROR_PATTERNS = [
  'failed to fetch dynamically imported module',
  'error loading dynamically imported module',
  'importing a module script failed',
  'unable to preload css',
  'loading chunk',
  'loading css chunk',
];

/** Window in which a second chunk failure counts as persistent (no further auto reload). */
export const CHUNK_RELOAD_WINDOW_MS = 30_000;

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const message =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? `${error.name} ${error.message}`
        : typeof (error as { message?: unknown }).message === 'string'
          ? (error as { message: string }).message
          : '';
  const lower = message.toLowerCase();
  return CHUNK_ERROR_PATTERNS.some((p) => lower.includes(p));
}

/** True when an automatic reload is still allowed (none happened within the window). */
export function shouldAutoReload(lastReloadAt: number | null, now: number): boolean {
  if (lastReloadAt === null || !Number.isFinite(lastReloadAt)) return true;
  return now - lastReloadAt >= CHUNK_RELOAD_WINDOW_MS || now < lastReloadAt;
}

function readLastReload(): number | null {
  const raw = sessionStorageSafe.get(STORAGE_KEYS.CHUNK_RELOAD_AT);
  return raw ? Number(raw) : null;
}

/** True when the browser knows that there is no connection. */
export const isOffline = (): boolean => navigator.onLine === false;

/** Reloads once if the guard allows it; returns whether a reload was triggered. */
export function reloadOnceForChunkError(now: number = Date.now()): boolean {
  if (isOffline()) return false;
  if (!shouldAutoReload(readLastReload(), now)) return false;
  // Not stored (storage full or blocked): the next page would reload again, without end.
  if (!sessionStorageSafe.set(STORAGE_KEYS.CHUNK_RELOAD_AT, String(now))) return false;
  window.location.reload();
  return true;
}

/**
 * True for a part that is not precached (`ON_DEMAND_MODULE` in `vite.config.ts`). Whoever imports it copes
 * without it, and on a Wi-Fi without internet it is missing though `isOffline()` is false: a reload would
 * only throw the drawing away (#2597). Safari names no file in its message, so there it is not recognised.
 */
const isOnDemandPart = (error: unknown): boolean =>
  error instanceof Error && error.message.includes('/assets/on-demand/');

/** Registers Vite's `vite:preloadError` handler (fired when a dynamic import's preload fails). */
export function installChunkErrorRecovery(): void {
  window.addEventListener('vite:preloadError', (event) => {
    if (isOnDemandPart(event.payload)) return;
    if (reloadOnceForChunkError()) event.preventDefault();
  });
}
