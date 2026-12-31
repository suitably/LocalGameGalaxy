/**
 * Imported decks of this device (IndexedDB) [ID: GAME-TUNETRACE-LIBRARY]
 */
import Dexie, { type Table } from 'dexie';
import type { Deck } from './types';

const db = new Dexie('TuneTraceDB') as Dexie & { decks: Table<Deck, string> };
// Version 1 (songs and playlists apart) was never released.
db.version(2).stores({ decks: 'id' });

/** Adds decks; one that is already there is replaced. */
export const saveDecks = async (decks: readonly Deck[]): Promise<void> => {
  await db.decks.bulkPut([...decks]);
};

/** Every loaded deck, by name. */
export const loadDecks = async (): Promise<Deck[]> => {
  const label = ({ name, id }: Deck) => name ?? id;
  return (await db.decks.toArray()).sort((a, b) => label(a).localeCompare(label(b)));
};

export const deleteDeck = (id: string): Promise<void> => db.decks.delete(id);
