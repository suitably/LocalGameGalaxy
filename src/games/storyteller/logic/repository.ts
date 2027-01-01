import { defaultPlayerName } from '../../../lib/defaultPlayerName';
import { v4 as uuidv4 } from 'uuid';
import {
  getAll,
  getByKey,
  putItem,
  updateItem,
  withStores,
  STORE_ENTRIES,
  STORE_GAMES,
} from './db';
import { DEFAULT_MODIFIER_SETTINGS } from './modifiers';
import { getRandomWords } from './storyLexicon';
import type { StoryEntry, StoryGameRecord, StoryModifierSettings, StoryPlayer } from '../types';
import { seatNewGame } from '../../../modules/player-management';
import { requestToPromise } from '../../../modules/async-game';
import { localId } from '../../../lib/secureRandom';

export const createStoryGame = async (payload: {
  name?: string;
  players: (string | { name: string; isRemote?: boolean })[];
  language?: string;
  modifiers?: StoryModifierSettings;
}): Promise<StoryGameRecord> => {
  const language = payload.language || 'de';
  const modifiers = payload.modifiers || DEFAULT_MODIFIER_SETTINGS;
  const initialRequiredWords = modifiers.wordRoulette.enabled
    ? getRandomWords(language, modifiers.wordRoulette.wordsPerTurn)
    : undefined;

  // Every player starts on this device; sharing a player's link makes them remote.
  const players: StoryPlayer[] = seatNewGame(
    (payload.players || []).map((p, index) => {
      const pName = typeof p === 'string' ? p.trim() : p.name.trim();
      return {
        id: localId(`player_${index + 1}`),
        name: pName || defaultPlayerName(index + 1),
      };
    }),
  );

  const now = new Date().toISOString();
  const gameRecord: StoryGameRecord = {
    id: uuidv4(),
    name: payload.name?.trim() || undefined,
    type: 'local',
    status: 'writing',
    turnNumber: 1,
    createdAt: now,
    updatedAt: now,
    players,
    currentPlayerIndex: 0,
    options: {
      language,
      modifiers,
    },
    currentRequiredWords: initialRequiredWords,
    statistics: {
      totalWords: 0,
      totalTurns: 0,
    },
  };

  await putItem(STORE_GAMES, gameRecord);
  return gameRecord;
};

export const getStoryGame = async (id: string): Promise<StoryGameRecord | null> => {
  return getByKey<StoryGameRecord>(STORE_GAMES, id);
};

/**
 * Changes the stored story in one transaction, `updatedAt` included as `change` returns it.
 * `current` is `null` for a story this device does not have yet; what is returned creates it.
 */
export const replaceStoryGame = async (
  id: string,
  change: (current: StoryGameRecord | null) => StoryGameRecord,
): Promise<StoryGameRecord> => updateItem<StoryGameRecord>(STORE_GAMES, id, change);

/** A change made on this device: sets `updatedAt`, unless the updater returns `current` itself. */
export const updateStoryGame = async (
  id: string,
  updater: ((current: StoryGameRecord) => StoryGameRecord) | Partial<StoryGameRecord>,
): Promise<StoryGameRecord> =>
  replaceStoryGame(id, (current) => {
    if (!current) throw new Error(`Game ${id} not found`);
    const updates = typeof updater === 'function' ? updater(current) : updater;
    return updates === current
      ? current
      : { ...current, ...updates, updatedAt: new Date().toISOString() };
  });

export const listStoryGames = async (): Promise<StoryGameRecord[]> => {
  const games = await getAll<StoryGameRecord>(STORE_GAMES, 'byUpdatedAt', null, 'prev');
  return games;
};

/** Deletes a story and its entries in one transaction: an interruption leaves all of it or nothing. */
export const deleteStoryGame = (id: string): Promise<void> =>
  withStores([STORE_GAMES, STORE_ENTRIES], 'readwrite', async (transaction) => {
    const entries = transaction.objectStore(STORE_ENTRIES);
    const keys = await requestToPromise(entries.index('byGame').getAllKeys(IDBKeyRange.only(id)));
    for (const key of keys) await requestToPromise(entries.delete(key));
    await requestToPromise(transaction.objectStore(STORE_GAMES).delete(id));
  });

export const fetchEntriesForGame = async (gameId: string): Promise<StoryEntry[]> => {
  const entries = await getAll<StoryEntry>(
    STORE_ENTRIES,
    'byGame',
    IDBKeyRange.only(gameId),
    'next',
  );
  return entries.sort((a, b) => a.turnNumber - b.turnNumber);
};

/**
 * Stores the entry of the current turn and moves the story on in one transaction: both are
 * written, or neither. `advance` runs inside it, synchronously, on the story as stored now.
 */
export const commitTurn = (
  entryData: Omit<StoryEntry, 'id'>,
  advance: (current: StoryGameRecord) => StoryGameRecord,
): Promise<StoryGameRecord> =>
  withStores([STORE_GAMES, STORE_ENTRIES], 'readwrite', async (transaction) => {
    const games = transaction.objectStore(STORE_GAMES);
    const current: StoryGameRecord | undefined = await requestToPromise(
      games.get(entryData.gameId),
    );
    if (current?.turnNumber !== entryData.turnNumber) {
      throw new Error(`Turn ${entryData.turnNumber} of story ${entryData.gameId} is over`);
    }
    const next = { ...advance(current), updatedAt: new Date().toISOString() };
    const entry: StoryEntry = { ...entryData, id: uuidv4() };
    await requestToPromise(transaction.objectStore(STORE_ENTRIES).put(entry));
    await requestToPromise(games.put(next));
    return next;
  });

/**
 * Writes the story and entries `change` returns for what is stored (`null` for an unknown story) in
 * one transaction: all of it, or nothing. `change` runs inside it, synchronously; a throw writes
 * nothing.
 */
export const writeStoryWithEntries = (
  id: string,
  change: (
    current: StoryGameRecord | null,
    stored: StoryEntry[],
  ) => { game: StoryGameRecord; entries: StoryEntry[] },
): Promise<StoryGameRecord> =>
  withStores([STORE_GAMES, STORE_ENTRIES], 'readwrite', async (transaction) => {
    const games = transaction.objectStore(STORE_GAMES);
    const entryStore = transaction.objectStore(STORE_ENTRIES);
    const current: StoryGameRecord | undefined = await requestToPromise(games.get(id));
    const stored: StoryEntry[] = await requestToPromise(
      entryStore.index('byGame').getAll(IDBKeyRange.only(id)),
    );
    const { game, entries } = change(
      current ?? null,
      stored.sort((a, b) => a.turnNumber - b.turnNumber),
    );
    if (game !== current) await requestToPromise(games.put(game));
    for (const entry of entries) await requestToPromise(entryStore.put(entry));
    return game;
  });
