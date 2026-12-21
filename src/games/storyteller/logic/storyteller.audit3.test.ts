import { describe, expect, it, vi } from 'vitest';
import type { StoryGameRecord } from '../types';
import { checkWordInText } from './modifiers';

const store = vi.hoisted(() => ({ games: new Map<string, unknown>() }));
vi.mock('./repository', () => ({
  getStoryGame: vi.fn(async (id: string) => store.games.get(id) ?? null),
  fetchEntriesForGame: vi.fn(async () => []),
  updateStoryGame: vi.fn(async (id: string, u: (c: StoryGameRecord) => StoryGameRecord) => {
    const next = u(store.games.get(id) as StoryGameRecord);
    store.games.set(id, next);
    return next;
  }),
}));

import { LocalStoryEngine } from './engine';

describe('storyteller (audit3)', () => {
  it('LX-12: a roulette word with a space is found when typed with a hyphen or a double space', () => {
    expect(checkWordInText('The rubber-duck floated by', 'rubber duck')).toBe(true);
    expect(checkWordInText('A coffee  maker hummed', 'coffee maker')).toBe(true);
  });

  it('LX-13: renaming a player to blanks keeps the old name', async () => {
    store.games.set('g', {
      id: 'g',
      players: [{ id: 'a', name: 'Alice' }],
      options: { modifiers: {} },
    });
    const snap = await LocalStoryEngine.updateGameDetails('g', {
      players: [{ id: 'a', name: '   ' }],
    });
    expect(snap.game.players[0].name).toBe('Alice');
  });
});
