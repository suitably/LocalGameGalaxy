/** Storyteller on a real (fake) IndexedDB: a turn is stored whole or not at all (#1757). */
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAll, putItem, STORE_ENTRIES, STORE_GAMES } from './db';
import { LocalStoryEngine } from './engine';
import { deleteStoryGame } from './repository';
import type { StoryEntry, StoryGameRecord } from '../types';

vi.stubGlobal('window', globalThis);
afterEach(() => vi.restoreAllMocks());

const newStory = () => LocalStoryEngine.createGame({ players: ['Ann', 'Ben'], language: 'en' });
const entriesOf = async (gameId: string) =>
  (await getAll<StoryEntry>(STORE_ENTRIES)).filter((e) => e.gameId === gameId);

/** The entry of the current turn without the step to the next one, as older versions left it. */
const entryOf = (game: StoryGameRecord): StoryEntry => ({
  id: `left-behind-${game.id}`,
  gameId: game.id,
  turnNumber: game.turnNumber,
  authorId: game.players[0].id,
  authorName: 'Ann',
  text: 'Once upon a time',
  wordCount: 4,
  submittedAt: '2026-01-01T00:00:00.000Z',
});

/** Writes to one store fail, as with a full disk. */
function failWritesTo(storeName: string) {
  const put = IDBObjectStore.prototype.put;
  return vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    ...args: Parameters<typeof put>
  ) {
    if (this.name === storeName) throw new DOMException('full', 'QuotaExceededError');
    return put.apply(this, args);
  });
}

describe('submitting a turn', () => {
  it('stores the text and moves the story on', async () => {
    const { id } = await newStory();
    const { game, entries } = await LocalStoryEngine.submitTurn(id, { text: 'It was dark' });
    expect(entries.map((e) => e.text)).toEqual(['It was dark']);
    expect(game).toMatchObject({ turnNumber: 2, currentPlayerIndex: 1 });
    expect(await LocalStoryEngine.getGameSnapshot(id)).toEqual({ game, entries });
  });

  it('leaves nothing behind when the story cannot be moved on, and works the next time', async () => {
    const { id } = await newStory();
    const broken = failWritesTo(STORE_GAMES);
    await expect(LocalStoryEngine.submitTurn(id, { text: 'Lost' })).rejects.toThrow('full');
    broken.mockRestore();
    expect(await entriesOf(id)).toEqual([]);

    const { game, entries } = await LocalStoryEngine.submitTurn(id, { text: 'Second try' });
    expect(entries.map((e) => e.text)).toEqual(['Second try']);
    expect(game.turnNumber).toBe(2);
  });

  it('counts once when two tabs hand in the same turn', async () => {
    const { id } = await newStory();
    const results = await Promise.allSettled(
      ['one', 'two'].map((text) => LocalStoryEngine.submitTurn(id, { text })),
    );
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await entriesOf(id)).toHaveLength(1);
    expect((await LocalStoryEngine.getGameSnapshot(id)).game.turnNumber).toBe(2);
  });
});

describe('a story an interrupted submit left behind', () => {
  it('goes on after the stored text when it is opened', async () => {
    const story = await newStory();
    await putItem(STORE_ENTRIES, entryOf(story));
    const opened = await LocalStoryEngine.getGameSnapshot(story.id);
    expect(opened.game).toMatchObject({
      turnNumber: 2,
      currentPlayerIndex: 1,
      statistics: { totalWords: 4, totalTurns: 1 },
    });
    const { entries } = await LocalStoryEngine.submitTurn(story.id, { text: 'there was a cat' });
    expect(entries.map((e) => e.authorName)).toEqual(['Ann', 'Ben']);
  });

  it('is repaired as well when it arrives from another device', async () => {
    const story = { ...(await newStory()), id: 'from-afar' };
    await LocalStoryEngine.importSnapshot({ game: story, entries: [entryOf(story)] });
    const { entries } = await LocalStoryEngine.submitTurn(story.id, { text: 'there was a cat' });
    expect(entries.map((e) => e.turnNumber)).toEqual([1, 2]);
  });

  it('is ahead of the copy without the stored text', async () => {
    const story = await newStory();
    await putItem(STORE_ENTRIES, entryOf(story));
    const result = await LocalStoryEngine.importSnapshot({ game: story, entries: [] });
    expect(result).toMatchObject({ updated: false, ahead: true, game: { turnNumber: 2 } });
  });
});

describe('importing a story while the storage runs full (#2533)', () => {
  /** A story of another device after so many turns. */
  const afterTurns = (story: StoryGameRecord, turns: number) => ({
    game: { ...story, turnNumber: turns + 1, name: `after ${turns}` },
    entries: Array.from({ length: turns }, (_, i) => ({
      ...entryOf({ ...story, turnNumber: i + 1 }),
      id: `${story.id}-${i + 1}`,
      text: `after ${turns}`,
    })),
  });
  /** There is room for so many writes, then the disk is full. */
  function failWritesAfter(room: number) {
    const put = IDBObjectStore.prototype.put;
    return vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      ...args: Parameters<typeof put>
    ) {
      if (room-- <= 0) throw new DOMException('full', 'QuotaExceededError');
      return put.apply(this, args);
    });
  }

  it.each([1, 2])('stores nothing of a new story with room for %i of 3 writes', async (room) => {
    const snapshot = afterTurns({ ...(await newStory()), id: `new-${room}` }, 2);
    const full = failWritesAfter(room);
    await expect(LocalStoryEngine.importSnapshot(snapshot)).rejects.toThrow('full');
    full.mockRestore();
    expect((await LocalStoryEngine.listGames()).map((g) => g.id)).not.toContain(snapshot.game.id);
    expect(await entriesOf(snapshot.game.id)).toEqual([]);

    await LocalStoryEngine.importSnapshot(snapshot);
    expect(await LocalStoryEngine.getGameSnapshot(snapshot.game.id)).toEqual(snapshot);
  });

  it.each([1, 2])('keeps the stored story with room for %i of 3 writes', async (room) => {
    const story = { ...(await newStory()), id: `known-${room}` };
    await LocalStoryEngine.importSnapshot(afterTurns(story, 1));
    const before = await LocalStoryEngine.getGameSnapshot(story.id);
    const full = failWritesAfter(room);
    await expect(LocalStoryEngine.importSnapshot(afterTurns(story, 2))).rejects.toThrow('full');
    full.mockRestore();
    expect(await LocalStoryEngine.getGameSnapshot(story.id)).toEqual(before);
  });
});

describe('deleting a story', () => {
  it('removes its entries and no others', async () => {
    const [gone, kept] = [await newStory(), await newStory()];
    for (const { id } of [gone, kept]) await LocalStoryEngine.submitTurn(id, { text: 'A line' });
    await deleteStoryGame(gone.id);
    expect(await entriesOf(gone.id)).toEqual([]);
    expect(await entriesOf(kept.id)).toHaveLength(1);
    await expect(LocalStoryEngine.getGameSnapshot(gone.id)).rejects.toThrow('not found');
  });

  it('keeps the whole story when the deletion fails half way', async () => {
    const { id } = await newStory();
    await LocalStoryEngine.submitTurn(id, { text: 'A line' });
    const remove = IDBObjectStore.prototype.delete;
    vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementation(function (
      this: IDBObjectStore,
      key,
    ) {
      if (this.name === STORE_GAMES) throw new Error('interrupted');
      return remove.call(this, key);
    });
    await expect(deleteStoryGame(id)).rejects.toThrow('interrupted');
    vi.restoreAllMocks();
    expect((await LocalStoryEngine.getGameSnapshot(id)).entries).toHaveLength(1);
  });
});
