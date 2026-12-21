import type { SessionState } from './session';

export interface SavedSession {
  scope: string;
  state: SessionState;
}

/** Loose guard: `scope` is a string and `state` an object; `loadSession` checks the rest. */
export function isSavedSession(v: unknown): v is SavedSession {
  if (typeof v !== 'object' || v === null) return false;
  const { scope, state } = v as { scope?: unknown; state?: unknown };
  return typeof scope === 'string' && typeof state === 'object' && state !== null;
}
