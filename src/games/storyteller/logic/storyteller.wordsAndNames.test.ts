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

describe('checkWordInText word starts and compounds (#1175)', () => {
  it('does not accept a word hidden inside another word', () => {
    expect(checkWordInText('He pulled the string', 'ring')).toBe(false);
    expect(checkWordInText('Ein Ei', 'Bei')).toBe(false);
    expect(checkWordInText('Die Bärenhöhle', 'höhle')).toBe(true);
    expect(checkWordInText('Die Bärenhöhle', 'renhöhle')).toBe(false);
    expect(checkWordInText('Das Öhrchen', 'hrchen')).toBe(false);
  });

  it('keeps inflections and long compound parts', () => {
    expect(checkWordInText('Two rings', 'ring')).toBe(true);
    expect(checkWordInText('Das Piratenschiff sank', 'Schiff')).toBe(true);
    expect(checkWordInText('Ein Dampf-Schiff', 'Schiff')).toBe(true);
    expect(checkWordInText('Die Haustür', 'Tür')).toBe(false);
    expect(checkWordInText('Die Äpfel', 'Äpfel')).toBe(true);
  });
});
