import { STORAGE_PREFIXES } from '../../../../lib/storage';
import type { SessionState } from './session';

export interface SavedSession {
  scope: string;
  state: SessionState;
  /** When it was written (ms); missing in entries from before #1295. */
  savedAt?: number;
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

/** A match that was started and not ended. */
export const isStartedSession = (v: unknown): boolean =>
  isSavedSession(v) && !!v.state.game && Array.isArray(v.state.players);
