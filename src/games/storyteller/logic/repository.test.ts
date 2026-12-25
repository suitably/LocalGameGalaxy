/** The stored stories on a (fake) IndexedDB with the real schema and indexes (#1604). */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requestToPromise } from '../../../modules/async-game';
import { getAll, STORE_ENTRIES, STORE_GAMES } from './db';
import { DEFAULT_MODIFIER_SETTINGS } from './modifiers';
import {
  createStoryGame,
  deleteStoryGame,
  fetchEntriesForGame,
  getStoryGame,
  listStoryGames,
  replaceStoryGame,
  updateStoryGame,
  upsertEntry,
} from './repository';
import type { StoryEntry, StoryGameRecord } from '../types';

vi.stubGlobal('window', globalThis);

const entry = (gameId: string, turnNumber: number): StoryEntry => ({
  id: `${gameId}-${turnNumber}`,
  gameId,
  turnNumber,
  authorId: 'a',
  authorName: 'Ann',
  text: `turn ${turnNumber}`,
  wordCount: 2,
  submittedAt: '2026-01-01T00:00:00.000Z',
});

/** Stores a story exactly as given, as a state received by sync is. */
const storeGame = (game: StoryGameRecord) => replaceStoryGame(game.id, () => game);

beforeEach(async () => {
  await listStoryGames(); // creates the database
  const db = await requestToPromise(indexedDB.open('storyteller-local'));
  const { objectStoreNames } = db;
  const transaction = db.transaction(objectStoreNames, 'readwrite');
  for (const name of objectStoreNames) {
    await requestToPromise(transaction.objectStore(name).clear());
  }
  db.close();
});

describe('createStoryGame', () => {
  it('stores a story at its first turn, names trimmed and blank ones filled in', async () => {
    const game = await createStoryGame({
      name: '  Tale ',
      players: [' Ann ', '   ', { name: 'Ann' }],
      language: 'en',
    });
    expect(await getStoryGame(game.id)).toEqual(game);
    expect(game).toMatchObject({
      name: 'Tale',
      status: 'writing',
      turnNumber: 1,
      currentPlayerIndex: 0,
      statistics: { totalWords: 0, totalTurns: 0 },
      options: { language: 'en', modifiers: DEFAULT_MODIFIER_SETTINGS },
    });
    const [ann, blank, secondAnn] = game.players;
    expect([ann.name, secondAnn.name]).toEqual(['Ann', 'Ann']);
    expect(blank.name).toMatch(/2/);
    expect(new Set(game.players.map((p) => p.id)).size).toBe(3);
  });

  it('seats every player on this device', async () => {
    const { players } = await createStoryGame({
      players: ['Ann', { name: 'Ben', isRemote: true }],
    });
    expect(players.map((p) => p.isRemote)).toEqual([false, false]);
    expect(players[0].seat?.deviceId).toBeTruthy();
    expect(players[1].seat?.deviceId).toBe(players[0].seat?.deviceId);
  });

  it('has no name for a blank one, and draws words only with the roulette on', async () => {
    const plain = await createStoryGame({ name: '  ', players: ['Ann'] });
    expect(plain.name).toBeUndefined();
    expect(plain.currentRequiredWords).toBeUndefined();
    const wordRoulette = { enabled: true, wordsPerTurn: 2 };
    const modifiers = { ...DEFAULT_MODIFIER_SETTINGS, wordRoulette };
    const drawn = await createStoryGame({ players: ['Ann'], language: 'en', modifiers });
    expect(drawn.currentRequiredWords).toHaveLength(2);
  });
});

describe('changing a stored story', () => {
  it('sets updatedAt for a change made here, given as a patch or as a function', async () => {
    const game = await createStoryGame({ players: ['Ann'] });
    await storeGame({ ...game, updatedAt: '2026-01-01T00:00:00.000Z' });
    const patched = await updateStoryGame(game.id, { name: 'New' });
    expect(patched.name).toBe('New');
    expect(patched.updatedAt > '2026-01-01T00:00:00.000Z').toBe(true);
    const done = await updateStoryGame(game.id, (g) => ({ ...g, status: 'completed' }));
    expect(done).toMatchObject({ name: 'New', status: 'completed' });
    expect(await getStoryGame(game.id)).toEqual(done);
  });

  it('leaves the row alone when nothing changes, and keeps updatedAt of a replacement', async () => {
    const game = await createStoryGame({ players: ['Ann'] });
    expect(await updateStoryGame(game.id, (g) => g)).toEqual(game);
    const updatedAt = '2025-01-01T00:00:00.000Z';
    await storeGame({ ...game, updatedAt });
    expect((await getStoryGame(game.id))?.updatedAt).toBe(updatedAt);
  });

  it('rejects a patch of an unknown id and stores nothing', async () => {
    await expect(updateStoryGame('nope', { name: 'x' })).rejects.toThrow('nope not found');
    expect(await getAll(STORE_GAMES)).toEqual([]);
    expect(await getStoryGame('nope')).toBeNull();
  });

  it('lets a replacement create a story this device does not have yet (#1490)', async () => {
    const game = await createStoryGame({ players: ['Ann'] });
    const received = { ...game, id: 'received' };
    const change = vi.fn(() => received);
    expect(await replaceStoryGame('received', change)).toEqual(received);
    expect(change).toHaveBeenCalledWith(null);
    expect(await getStoryGame('received')).toEqual(received);
  });
});

describe('lists', () => {
  it('names the story changed last first', async () => {
    const game = await createStoryGame({ players: ['Ann'] });
    for (const [id, month] of [
      ['old', '01'],
      ['new', '03'],
      ['middle', '02'],
    ]) {
      await storeGame({ ...game, id, updatedAt: `2026-${month}-01T00:00:00.000Z` });
    }
    await storeGame({ ...game, updatedAt: '2025-01-01T00:00:00.000Z' });
    expect((await listStoryGames()).map((g) => g.id)).toEqual(['new', 'middle', 'old', game.id]);
  });

  it('gives the entries of one story in turn order', async () => {
    for (const turn of [10, 2, 1]) await upsertEntry(entry('g1', turn));
    await upsertEntry(entry('g2', 3));
    expect((await fetchEntriesForGame('g1')).map((e) => e.turnNumber)).toEqual([1, 2, 10]);
    expect(await fetchEntriesForGame('none')).toEqual([]);
  });

  it('refuses a second entry for the same turn', async () => {
    await upsertEntry(entry('g1', 1));
    await expect(upsertEntry({ ...entry('g1', 1), id: 'other' })).rejects.toThrow();
    expect(await fetchEntriesForGame('g1')).toHaveLength(1);
  });
});

describe('deleteStoryGame', () => {
  it('removes the story with its entries, and nothing of another story', async () => {
    const [gone, kept] = [
      await createStoryGame({ players: ['Ann'] }),
      await createStoryGame({ players: ['Ben'] }),
    ];
    for (const { id } of [gone, kept]) {
      await upsertEntry(entry(id, 1));
      await upsertEntry(entry(id, 2));
    }
    await deleteStoryGame(gone.id);
    expect(await getStoryGame(gone.id)).toBeNull();
    expect((await listStoryGames()).map((g) => g.id)).toEqual([kept.id]);
    const left = await getAll<StoryEntry>(STORE_ENTRIES);
    expect(left.map((e) => e.gameId)).toEqual([kept.id, kept.id]);
  });
});
