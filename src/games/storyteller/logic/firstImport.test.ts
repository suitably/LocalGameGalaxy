/** #1490: two states of a story this device does not have yet arrive together. */
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { StoryGameSnapshot } from '../types';
import { LocalStoryEngine } from './engine';

beforeEach(() => {
  vi.stubGlobal('window', { indexedDB: new IDBFactory() });
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
});
afterEach(() => vi.unstubAllGlobals());

/** The story as another device has it after so many turns. */
function snapshotOf(id: string, turns: number): StoryGameSnapshot {
  const time = new Date(Date.UTC(2026, 11, 25, 12, turns)).toISOString();
  return {
    game: {
      id,
      type: 'local',
      status: 'writing',
      turnNumber: turns + 1,
      createdAt: time,
      updatedAt: time,
      players: [
        { id: 'a', name: 'Anna' },
        { id: 'b', name: 'Ben' },
      ],
      currentPlayerIndex: turns % 2,
      options: { language: 'en' } as StoryGameSnapshot['game']['options'],
    },
    entries: Array.from({ length: turns }, (_, i) => ({
      id: `${id}-${i + 1}`,
      gameId: id,
      turnNumber: i + 1,
      authorId: i % 2 ? 'b' : 'a',
      authorName: i % 2 ? 'Ben' : 'Anna',
      text: `Turn ${i + 1}`,
      wordCount: 2,
      submittedAt: time,
    })),
  };
}

it.each([
  ['the newer first', [6, 5]],
  ['the older first', [5, 6]],
])('keeps the newer state, %s', async (name, order) => {
  const id = `story ${name}`;
  const results = await Promise.all(
    order.map((turns) => LocalStoryEngine.importSnapshot(snapshotOf(id, turns))),
  );
  const { game, entries } = await LocalStoryEngine.getGameSnapshot(id);
  expect(game.turnNumber).toBe(7);
  expect(entries.map((e) => e.turnNumber)).toEqual([1, 2, 3, 4, 5, 6]);
  // The older one that came second is answered, so the broker keeps the newer state.
  expect(results.map((r) => Boolean(r.ahead))).toEqual([false, order[1] === 5]);
});
