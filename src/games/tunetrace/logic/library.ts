/**
 * Imported decks and corrected songs of this device (IndexedDB) [ID: GAME-TUNETRACE-LIBRARY]
 */
import Dexie, { type Table } from 'dexie';
import { applyCorrections, changedFields, correctionId, listedSong } from './corrections';
import type { Correction, Deck, Song } from './types';

const db = new Dexie('TuneTraceDB') as Dexie & {
  decks: Table<Deck, string>;
  corrections: Table<Correction, string>;
};
// Version 1 (songs and playlists apart) was never released.
db.version(2).stores({ decks: 'id' });
db.version(3).stores({ decks: 'id', corrections: 'id' });

/** Adds decks; one that is already there is replaced. */
export const saveDecks = async (decks: readonly Deck[]): Promise<void> => {
  await db.decks.bulkPut([...decks]);
};

/** Every loaded deck, by name, with the user's corrections. */
export const loadDecks = async (): Promise<Deck[]> => {
  const label = ({ name, id }: Deck) => name ?? id;
  const [decks, corrections] = await Promise.all([db.decks.toArray(), db.corrections.toArray()]);
  return applyCorrections(decks, corrections).sort((a, b) => label(a).localeCompare(label(b)));
};

/** Decks as they were loaded, with the corrections of this device. */
export const withCorrections = async (decks: readonly Deck[]): Promise<Deck[]> =>
  applyCorrections(decks, await db.corrections.toArray());

export const deleteDeck = (id: string): Promise<void> => db.decks.delete(id);

const fieldsOf = ({ title, artist, year, youtubeId }: Song): Correction['song'] => ({
  title,
  artist,
  year,
  youtubeId,
});

/** Keeps `song` as the corrected `before`; null goes back to what the list says. */
export const saveCorrection = async (before: Song, song: Song | null): Promise<void> => {
  const listed = listedSong(before);
  const id = correctionId(listed);
  if (!song || !changedFields(song, listed).length) return db.corrections.delete(id);
  await db.corrections.put({ id, song: fieldsOf(song), listed: fieldsOf(listed) });
};
