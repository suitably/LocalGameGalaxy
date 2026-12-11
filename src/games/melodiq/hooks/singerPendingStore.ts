import { useSyncExternalStore } from 'react';
import { addPending, PENDING_SINGER_TTL_MS, type PendingSingerToggle } from '../logic/singerTarget';

const EMPTY: readonly PendingSingerToggle[] = [];
let byTarget: Record<string, readonly PendingSingerToggle[]> = {};
const listeners = new Set<() => void>();

function set(key: string, next: readonly PendingSingerToggle[]) {
  const rest = Object.fromEntries(Object.entries(byTarget).filter(([k]) => k !== key));
  byTarget = next.length > 0 ? { ...rest, [key]: next } : rest;
  listeners.forEach((l) => l());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/**
 * Unconfirmed singer toggles per target, shared by every component showing that song so a row,
 * the now-playing block and the dialog agree while a phone waits for the host.
 */
export function usePendingSingers(key: string): readonly PendingSingerToggle[] {
  return useSyncExternalStore(subscribe, () => byTarget[key] ?? EMPTY);
}

export function replacePendingSingers(key: string, next: readonly PendingSingerToggle[]) {
  if (next !== (byTarget[key] ?? EMPTY)) set(key, next);
}

export function addPendingSinger(key: string, toggle: PendingSingerToggle) {
  set(key, addPending(byTarget[key] ?? EMPTY, toggle));
  setTimeout(() => {
    const now = byTarget[key] ?? EMPTY;
    const kept = now.filter((p) => p.at !== toggle.at || p.id !== toggle.id);
    if (kept.length !== now.length) set(key, kept);
  }, PENDING_SINGER_TTL_MS);
}
