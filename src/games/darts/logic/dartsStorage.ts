import { getDartsResult } from './dartsReducer';
import { makeThrow } from './dartThrow';
import type { DartThrow, PersistedState, Turn } from './dartsTypes';

/** Games saved before stored the bullseye as value 50; it is the double 25. */
const migrateThrow = (t: DartThrow): DartThrow =>
  (t.value as number) === 50 ? makeThrow(25, 2) : t;
const migrateTurn = (turn: Turn): Turn => ({ ...turn, throws: turn.throws.map(migrateThrow) });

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
    turns: Array.isArray(parsed.turns) ? parsed.turns.map(migrateTurn) : [],
    currentPlayerIndex:
      typeof parsed.currentPlayerIndex === 'number' &&
      Number.isInteger(parsed.currentPlayerIndex) &&
      parsed.currentPlayerIndex >= 0 &&
      parsed.currentPlayerIndex < parsed.players.length
        ? parsed.currentPlayerIndex
        : 0,
    currentTurnThrows: Array.isArray(parsed.currentTurnThrows)
      ? parsed.currentTurnThrows.map(migrateThrow)
      : [],
    winner: parsed.winner ?? null,
  };
}

/** A match with throws and no result yet; the page also saves an untouched one. */
export function isRunningDartsMatch(raw: unknown): boolean {
  const saved = parseDartsState(raw);
  if (!saved || saved.turns.length + saved.currentTurnThrows.length === 0) return false;
  return getDartsResult(saved).status === 'running';
}
