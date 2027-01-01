import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoryEntry, StoryGameRecord } from '../types';
import { DEFAULT_MODIFIER_SETTINGS } from './modifiers';
import type * as Repository from './repository';

const store = vi.hoisted(() => ({
  games: new Map<string, StoryGameRecord>(),
  entries: new Map<string, StoryEntry>(),
}));

vi.mock('./repository', () => ({
  getStoryGame: vi.fn(async (id: string) => store.games.get(id) ?? null),
  fetchEntriesForGame: vi.fn(async (gameId: string) =>
    [...store.entries.values()]
      .filter((e) => e.gameId === gameId)
      .sort((a, b) => a.turnNumber - b.turnNumber),
  ),
  updateStoryGame: vi.fn(async (id: string, u: Partial<StoryGameRecord>) => {
    const next = { ...store.games.get(id)!, ...u };
    store.games.set(id, next);
    return next;
  }),
  writeStoryWithEntries: vi.fn<typeof Repository.writeStoryWithEntries>(async (id, change) => {
    const stored = [...store.entries.values()].filter((e) => e.gameId === id);
    const { game, entries } = change(store.games.get(id) ?? null, stored);
    for (const entry of entries) store.entries.set(entry.id, entry);
    return store.games.set(id, game).get(id)!;
  }),
  commitTurn: vi.fn(),
  createStoryGame: vi.fn(),
  listStoryGames: vi.fn(),
}));

import { isStorySnapshotNewer, LocalStoryEngine } from './engine';

const game = (o: Partial<StoryGameRecord> = {}): StoryGameRecord => ({
  id: 'g',
  type: 'local',
  status: 'writing',
  turnNumber: 2,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  players: [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
  ],
  currentPlayerIndex: 0,
  options: { language: 'en', modifiers: DEFAULT_MODIFIER_SETTINGS },
  ...o,
});
const entry = (id: string, turnNumber: number): StoryEntry => ({
  id,
  gameId: 'g',
  turnNumber,
  authorId: 'a',
  authorName: 'A',
  text: 't',
  wordCount: 1,
  submittedAt: '2026-01-01T00:00:00.000Z',
});

beforeEach(() => {
  store.games.clear();
  store.entries.clear();
});

describe('storyteller audit', () => {
  it('LC-ST-1: an older snapshot with a different name is not "newer" than a later rename', () => {
    const existing = game({ name: 'Renamed', updatedAt: '2026-02-01T00:00:00.000Z' });
    const stale = {
      game: game({ name: 'Old', updatedAt: '2026-01-01T00:00:00.000Z' }),
      entries: [entry('e1', 1)],
    };
    expect(isStorySnapshotNewer(stale, existing, [entry('e1', 1)])).toBe(false);
  });

  it('LC-ST-2: importing a snapshot never leaves two entries for the same turn', async () => {
    store.games.set('g', game({ updatedAt: '2026-01-01T00:00:00.000Z' }));
    store.entries.set('a1', entry('a1', 1));
    const snap = {
      game: game({ updatedAt: '2026-02-01T00:00:00.000Z' }),
      entries: [entry('b1', 1)],
    };
    await LocalStoryEngine.importSnapshot(snap);
    const turns = [...store.entries.values()].map((e) => e.turnNumber);
    expect(new Set(turns).size).toBe(turns.length);
  });
});
