// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { storage, STORAGE_PREFIXES } from '../../../../../lib/storage';
import { emptySession, sessionReducer, type SessionState } from '../session';
import { loadHandled, loadSession, ROOM_SESSION_MAX_AGE_MS, saveSession } from '../sessionStore';

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;
const PREFIX = STORAGE_PREFIXES.TABLETOP_SCRIPTED;

const match = (seed: number, scriptId = 'skat'): SessionState =>
  sessionReducer(emptySession(scriptId), {
    type: 'START',
    scriptId,
    seed,
    players: ['a', 'b', 'c'].map((id) => ({ id, name: id })),
  });
const seedOf = (scope: string, scriptId = 'skat') => {
  const state = loadSession(scriptId, scope, NOW);
  return state.game === null ? null : state.seed;
};
/** An entry as written before #1295: one per game, without a time. */
const saveOld = (scope: string, state: SessionState) =>
  storage.setJson(`${PREFIX}${state.scriptId}`, { scope, state });

beforeEach(() => storage.clear());

describe('one entry per game and owner (#1295)', () => {
  it('keeps the one-device match and the matches of two rooms apart', () => {
    saveSession('ROOM1', match(1), NOW);
    saveSession('ROOM2', match(2), NOW);
    saveSession('local', match(3), NOW);
    expect(['ROOM1', 'ROOM2', 'local'].map((s) => seedOf(s))).toEqual([1, 2, 3]);
    saveSession('local', emptySession('skat'), NOW);
    expect(['ROOM1', 'ROOM2', 'local'].map((s) => seedOf(s))).toEqual([1, 2, null]);
    saveSession('local', match(4), NOW);
    saveSession('ROOM1', emptySession('skat'), NOW);
    expect(['ROOM1', 'ROOM2', 'local'].map((s) => seedOf(s))).toEqual([null, 2, 4]);
  });

  it('restores the whole state', () => {
    saveSession('ROOM1', match(1), NOW);
    expect(loadSession('skat', 'ROOM1', NOW)).toEqual(match(1));
  });

  it('restores the ids of the moves in a room match; an entry without them still opens', () => {
    saveSession('ROOM1', match(1), NOW, { b: ['x'] });
    expect(loadHandled('skat', 'ROOM1')).toEqual({ b: ['x'] });
    for (const handled of [undefined, null, 'x', { b: [1] }]) {
      const entry = { scope: 'ROOM1', state: match(1), savedAt: NOW, handled };
      storage.setJson(`${PREFIX}skat:ROOM1`, entry);
      expect(loadHandled('skat', 'ROOM1')).toEqual({});
      expect(loadSession('skat', 'ROOM1', NOW)).toEqual(match(1));
    }
    expect(loadHandled('skat', 'ROOM2')).toEqual({});
  });

  it('starts empty from an entry it cannot read', () => {
    saveSession('ROOM1', match(1), NOW);
    const [key] = storage.findKeysWithPrefix(PREFIX);
    for (const broken of ['{', '[]', JSON.stringify({ scope: 'ROOM1', state: {} })]) {
      storage.set(key, broken);
      expect(loadSession('skat', 'ROOM1', NOW)).toEqual(emptySession('skat'));
    }
  });
});

describe('entries saved before #1295', () => {
  it.each(['ROOM1', 'local'])('restores a running match of %s after the update', (scope) => {
    saveOld(scope, match(7));
    expect(loadSession('skat', scope, NOW)).toEqual(match(7));
    // Moved, not copied, and still there after the next reload.
    expect(storage.get(`${PREFIX}skat`)).toBe('');
    expect(seedOf(scope)).toBe(7);
  });

  it('keeps the room match when the one-device page is opened first', () => {
    saveOld('ROOM1', match(7));
    expect(seedOf('local')).toBeNull();
    saveSession('local', emptySession('skat'), NOW);
    expect(seedOf('ROOM1')).toBe(7);
  });

  it('does not bring back a match that ended before the first read', () => {
    saveOld('ROOM1', match(7));
    saveSession('ROOM1', emptySession('skat'), NOW);
    expect(seedOf('ROOM1')).toBeNull();
  });

  it('never replaces a newer entry', () => {
    saveSession('ROOM1', match(8), NOW);
    saveOld('ROOM1', match(7));
    expect(seedOf('ROOM1')).toBe(8);
    expect(storage.get(`${PREFIX}skat`)).toBe('');
  });

  it('is not cleaned up right after the move', () => {
    saveOld('ROOM1', match(7));
    loadSession('skat', 'local', NOW);
    loadSession('durak', 'local', NOW + DAY);
    expect(seedOf('ROOM1')).toBe(7);
  });
});

describe('cleaning up', () => {
  const later = NOW + ROOM_SESSION_MAX_AGE_MS;

  it('removes room matches nobody touched for a long time, of every game', () => {
    saveSession('ROOM1', match(1), NOW);
    saveSession('ROOM2', match(2, 'durak'), NOW);
    saveSession('ROOM3', match(3), NOW + DAY);
    loadSession('skat', 'local', later);
    expect([seedOf('ROOM1'), seedOf('ROOM2', 'durak'), seedOf('ROOM3')]).toEqual([null, null, 3]);
  });

  it('keeps one-device matches, table settings and the match being opened', () => {
    saveSession('local', match(1), NOW);
    saveSession('ROOM1', match(2), NOW);
    storage.setJson(`${STORAGE_PREFIXES.TABLETOP_SCRIPT_OPTIONS}skat`, { x: true });
    expect(loadSession('skat', 'ROOM1', later).seed).toBe(2);
    expect(seedOf('local')).toBe(1);
    expect(storage.getJson(`${STORAGE_PREFIXES.TABLETOP_SCRIPT_OPTIONS}skat`, null)).toEqual({
      x: true,
    });
  });

  it('leaves entries of other games from before #1295 for when that game is opened', () => {
    saveOld('ROOM1', match(5, 'durak'));
    loadSession('skat', 'local', later);
    expect(seedOf('ROOM1', 'durak')).toBe(5);
  });
});
