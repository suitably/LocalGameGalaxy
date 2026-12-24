import type { KniffelState } from './types';

/**
 * Guard for the saved local game. Loose on purpose: only what the loader dereferences (a
 * non-empty `players` array) is checked, so saves from older versions keep loading.
 */
export function isSavedKniffelState(v: unknown): v is KniffelState {
  if (typeof v !== 'object' || v === null) return false;
  const players = (v as { players?: unknown }).players;
  return Array.isArray(players) && players.length > 0;
}

/** A started and unfinished game; the page also saves the empty sheet. */
export const isRunningKniffelGame = (v: unknown): boolean =>
  isSavedKniffelState(v) && !v.isGameOver && (v.rollCount > 0 || v.moveHistory?.length > 0);
