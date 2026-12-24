import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from './storage';

// Melodiq reads `window.location` at import time; the node test environment has no window.
vi.stubGlobal('window', { location: { search: '' } });
const { loadRecentGames, playedEntryId, recordPlayed } = await import('./recentGames');

beforeEach(() => storage.clear());
afterAll(() => vi.unstubAllGlobals());

describe('playedEntryId', () => {
  it.each([
    ['/games/sudoku', '', 'sudoku'],
    ['/games/kniffel', '?room=ABC', 'kniffel'],
    ['/games/melodiq-notes', '', 'melodiq-notes'],
    ['/games/drawpot/p/123', '', 'drawpot'],
    ['/games/tabletop', '?local=1&gameId=skat', 'skat'],
    ['/games/tabletop', '?room=ABC&gameId=skat&seat=1', 'skat'],
    ['/games/tabletop', '?local=1&gameId=my-own-game', 'tabletop'],
  ])('%s%s is %s', (path, search, id) => expect(playedEntryId(path, search)).toBe(id));

  it.each([
    ['/', ''],
    ['/settings/games/sudoku', ''],
    ['/party', '?launch=tabletop&gameId=skat'],
    ['/games/tabletop', ''],
    ['/games/unknown', ''],
  ])('%s%s is no game', (path, search) => expect(playedEntryId(path, search)).toBeNull());
});

describe('recordPlayed', () => {
  it('keeps every game once, the newest first', () => {
    ['sudoku', 'darts', 'wordle', 'sudoku', 'sudoku'].forEach(recordPlayed);
    expect(loadRecentGames()).toEqual(['sudoku', 'wordle', 'darts']);
  });

  it('keeps a short list and ignores a record it cannot read', () => {
    for (let i = 0; i < 20; i++) recordPlayed(`game-${i}`);
    expect(loadRecentGames()).toHaveLength(8);
    storage.setJson(STORAGE_KEYS.RECENT_GAMES, { sudoku: 1 });
    expect(loadRecentGames()).toEqual([]);
    recordPlayed('darts');
    expect(loadRecentGames()).toEqual(['darts']);
  });
});
