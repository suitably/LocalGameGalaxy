/**
 * Keeps a running scripted game across reloads [ID: LOGIC-TABLETOP-SCRIPT-STORE]
 *
 * One entry per game id and owner on the device that owns the state: the local table (`scope`
 * `local`) or the party room it hosts (`scope` = room id), so the matches of one game do not
 * touch each other (#1295).
 */
import { storage, STORAGE_PREFIXES } from '../../../../lib/storage';
import { isHandledIds, type HandledIds } from '../../../../modules/room-game/sealed';
import { emptySession, type SessionState } from './session';
import {
  isSavedSession,
  LOCAL_SCOPE,
  SCOPE_SEPARATOR,
  sessionKey,
  type SavedSession,
} from './savedSession';
import type { ScriptOptions } from './scriptTypes';

/**
 * A room match nobody played on for this long is removed. The age decides, not whether the room
 * is still known here: a Stammtisch goes on with its match weeks after everybody left the room.
 */
export const ROOM_SESSION_MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000;

const PREFIX = STORAGE_PREFIXES.TABLETOP_SCRIPTED;
/** Before #1295 there was one entry per game, whoever owned it. */
const oldKeyOf = (scriptId: string) => `${PREFIX}${scriptId}`;

const read = (key: string): SavedSession | null => storage.getValidated(key, isSavedSession, null);

/** Moves an entry from before #1295 to its owner's key, unless the owner has a newer one. */
function moveOldEntry(scriptId: string, now: number): void {
  const oldKey = oldKeyOf(scriptId);
  if (!storage.get(oldKey)) return;
  const old = read(oldKey);
  // Removed first, so that the moved entry fits when the storage is nearly full.
  storage.remove(oldKey);
  if (!old) return;
  const key = sessionKey(scriptId, old.scope);
  if (!read(key)) storage.setJson<SavedSession>(key, { ...old, savedAt: now });
}

function removeStaleRooms(keep: string, now: number): void {
  for (const key of storage.findKeysWithPrefix(PREFIX)) {
    const [, scope] = key.slice(PREFIX.length).split(SCOPE_SEPARATOR);
    if (key === keep || scope === undefined || scope === LOCAL_SCOPE) continue;
    if (now - (read(key)?.savedAt ?? 0) >= ROOM_SESSION_MAX_AGE_MS) storage.remove(key);
  }
}

export function loadSession(scriptId: string, scope: string, now = Date.now()): SessionState {
  moveOldEntry(scriptId, now);
  const key = sessionKey(scriptId, scope);
  removeStaleRooms(key, now);
  const state = read(key)?.state;
  const valid =
    state && state.scriptId === scriptId && Array.isArray(state.players) && state.game !== null;
  return valid ? state : emptySession(scriptId);
}

/** The moves the saved match contains, so none counts twice after the host's page reloaded. */
export function loadHandled(scriptId: string, scope: string): HandledIds {
  const handled = read(sessionKey(scriptId, scope))?.handled;
  return isHandledIds(handled) ? handled : {};
}

export function saveSession(
  scope: string,
  state: SessionState,
  now = Date.now(),
  handled?: HandledIds,
): void {
  // Before the write: an ended match must not come back from its old entry.
  moveOldEntry(state.scriptId, now);
  const key = sessionKey(state.scriptId, scope);
  if (state.game === null) storage.remove(key);
  else storage.setJson<SavedSession>(key, { scope, state, savedAt: now, handled });
}

const optionsKey = (scriptId: string) => `${STORAGE_PREFIXES.TABLETOP_SCRIPT_OPTIONS}${scriptId}`;

/** The table settings this device chose last for the game (only booleans survive). */
export function loadTableOptions(scriptId: string): ScriptOptions {
  const raw = storage.getJson<unknown>(optionsKey(scriptId), null);
  if (!raw || typeof raw !== 'object') return {};
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>).filter(([, v]) => typeof v === 'boolean'),
  ) as ScriptOptions;
}

export function saveTableOptions(scriptId: string, options: ScriptOptions): void {
  storage.setJson(optionsKey(scriptId), options);
}
