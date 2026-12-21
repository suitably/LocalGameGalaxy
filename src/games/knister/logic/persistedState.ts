import type { KnisterLocalState } from './knisterLocal';

/** Loose guard for the saved local game: only the non-empty `players` array is checked. */
export function isSavedKnisterState(v: unknown): v is KnisterLocalState {
  if (typeof v !== 'object' || v === null) return false;
  const players = (v as { players?: unknown }).players;
  return Array.isArray(players) && players.length > 0;
}
