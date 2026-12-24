import type { GameState } from './types';

export interface SavedGameData {
  state: GameState;
  savedAt: string;
}

/**
 * Loose guard for the saved session: the reader only dereferences `state.players.length`, so only
 * that is required. `savedAt`, `phase` and `round` stay optional as older saves lack them.
 */
export function isSavedGameData(v: unknown): v is SavedGameData {
  if (typeof v !== 'object' || v === null) return false;
  const { state } = v as { state?: unknown };
  if (typeof state !== 'object' || state === null) return false;
  return Array.isArray((state as { players?: unknown }).players);
}

/** A saved session whose game is not over. */
export const isRunningWerewolfGame = (v: unknown): boolean =>
  isSavedGameData(v) && v.state.phase !== 'GAME_OVER';
