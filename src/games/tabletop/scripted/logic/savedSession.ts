import { STORAGE_PREFIXES } from '../../../../lib/storage';
import type { HandledIds } from '../../../../modules/room-game/sealed';
import type { SessionState } from './session';

export interface SavedSession {
  scope: string;
  state: SessionState;
  /** When it was written (ms); missing in entries from before #1295. */
  savedAt?: number;
  /** Party room: ids of the moves `state` contains, by player; missing before #2169. */
  handled?: HandledIds;
}

/** Loose guard: `scope` is a string and `state` an object; `loadSession` checks the rest. */
export function isSavedSession(v: unknown): v is SavedSession {
  if (typeof v !== 'object' || v === null) return false;
  const { scope, state } = v as { scope?: unknown; state?: unknown };
  return typeof scope === 'string' && typeof state === 'object' && state !== null;
}

/** The scope of the one-device match; every other scope is a room id. */
export const LOCAL_SCOPE = 'local';
/** Neither game ids nor room ids contain it. */
export const SCOPE_SEPARATOR = ':';

/** Where the match of one game and owner is kept. */
export const sessionKey = (scriptId: string, scope: string): string =>
  `${STORAGE_PREFIXES.TABLETOP_SCRIPTED}${scriptId}${SCOPE_SEPARATOR}${scope}`;

/**
 * A match that was started and is not over. The result of a finished match stays saved until
 * somebody starts the next one; games that end as a whole call that phase `matchEnd`.
 */
export const isStartedSession = (v: unknown): boolean =>
  isSavedSession(v) &&
  !!v.state.game &&
  (v.state.game as { phase?: unknown }).phase !== 'matchEnd' &&
  Array.isArray(v.state.players);
