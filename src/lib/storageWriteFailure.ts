/**
 * Remembers that this device could not store something [ID: LIB-STORAGE-WRITE-FAILURE]
 *
 * `storageCore` keeps a value whose write failed (storage full or blocked) in memory, so the running
 * game goes on, but a reload loses it. The first failure of a session is logged and announced here;
 * `useStorageWarning` tells the user. Leaf module: `logger` imports `storageCore`, so it is not used.
 */
import { STORAGE_KEYS, STORAGE_PREFIXES } from './storageKeys';

let failed = false;
const listeners = new Set<() => void>();

/** The key without what a prefixed key adds: that may be a room or party id. */
function loggableKey(key: string): string {
  if ((Object.values(STORAGE_KEYS) as string[]).includes(key)) return key;
  const known = Object.values(STORAGE_PREFIXES).find((p) => key.startsWith(p) || key.endsWith(p));
  return known ? `${known} (prefixed)` : '(unregistered key)';
}

export function reportStorageWriteFailure(key: string, error: unknown): void {
  if (failed) return;
  failed = true;
  const reason = (error as { name?: unknown } | null)?.name ?? 'unknown error';
  console.warn('[storage]', 'write failed, kept in memory only:', loggableKey(key), reason);
  // A write may happen while React renders; listeners set state.
  queueMicrotask(() => listeners.forEach((listener) => listener()));
}

/** True once a write failed in this session, also before anyone listened. */
export const hasStorageWriteFailed = (): boolean => failed;

/** Calls `listener` at the first failed write; returns the unsubscribe function. */
export function onStorageWriteFailure(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
