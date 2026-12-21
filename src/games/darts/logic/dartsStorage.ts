import type { PersistedState } from './dartsTypes';

/** Validates a raw stored value; returns null when it cannot represent a game. */
export function parseDartsState(raw: unknown): PersistedState | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = raw as Partial<PersistedState>;
  if (!parsed.settings || !Array.isArray(parsed.players) || parsed.players.length === 0) {
    return null;
  }
  return {
    settings: {
      mode: parsed.settings.mode ?? '501',
      doubleOut: parsed.settings.doubleOut ?? true,
    },
    players: parsed.players,
    turns: Array.isArray(parsed.turns) ? parsed.turns : [],
    currentPlayerIndex:
      typeof parsed.currentPlayerIndex === 'number' &&
      Number.isInteger(parsed.currentPlayerIndex) &&
      parsed.currentPlayerIndex >= 0 &&
      parsed.currentPlayerIndex < parsed.players.length
        ? parsed.currentPlayerIndex
        : 0,
    currentTurnThrows: Array.isArray(parsed.currentTurnThrows) ? parsed.currentTurnThrows : [],
    winner: parsed.winner ?? null,
  };
}
