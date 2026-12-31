/**
 * Imported decks, corrected songs and added cards of this device (IndexedDB) [ID: GAME-TUNETRACE-LIBRARY]
 */
import Dexie, { type Table } from 'dexie';
import { applyCorrections, changedFields, correctionId, listedSong } from './corrections';
import { additionsFor, mergeAdded } from './additions';
import type { AddedCard, Correction, Deck, DeckAdditions, Song, SongCard } from './types';

const db = new Dexie('TuneTraceDB') as Dexie & {
  decks: Table<Deck, string>;
  corrections: Table<Correction, string>;
  added: Table<AddedCard, [deck: string, number: string]>;
};
// Version 1 (songs and playlists apart) was never released.
db.version(2).stores({ decks: 'id' });
db.version(3).stores({ decks: 'id', corrections: 'id' });
db.version(4).stores({ decks: 'id', corrections: 'id', added: '[deck+number], deck' });

/** Adds decks; one that is already there is replaced. */
export const saveDecks = async (decks: readonly Deck[]): Promise<void> => {
  await db.decks.bulkPut([...decks]);
};

/** Every deck, by name, with the user's corrections and added cards. */
export const loadDecks = async (): Promise<Deck[]> => {
  const label = ({ name, id }: Deck) => name ?? id;
  const [decks, corrections, added] = await Promise.all([
    db.decks.toArray(),
    db.corrections.toArray(),
    db.added.toArray(),
  ]);
  return mergeAdded(applyCorrections(decks, corrections), added).sort((a, b) =>
    label(a).localeCompare(label(b)),
  );
};

/** Decks as they were loaded, with the corrections and added cards of this device. */
export const withOwnChanges = async (decks: readonly Deck[]): Promise<Deck[]> => {
  const [corrections, added] = await Promise.all([
    db.corrections.toArray(),
    db.added
      .where('deck')
      .anyOf(decks.map(({ id }) => id))
      .toArray(),
  ]);
  return mergeAdded(applyCorrections(decks, corrections), added);
};

/** Deletes a deck and the cards the user added to it. */
export const deleteDeck = (id: string): Promise<void> =>
  db.transaction('rw', db.decks, db.added, async () => {
    await db.decks.delete(id);
    await db.added.where('deck').equals(id).delete();
  });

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

/** Keeps a card the lists do not have; one that is already there is replaced. */
export const saveAddedCard = async (card: Omit<AddedCard, 'sent'>): Promise<void> => {
  await db.added.put({ ...card, song: fieldsOf(card.song) });
};

/** Changes the song of an added card, which then has to be submitted again. */
export const changeAddedCard = async ({ deck, number }: SongCard, song: Song): Promise<void> => {
  await db.added.update([deck, number], { song: fieldsOf(song), sent: undefined });
};

/** The added cards the collection can take, sent ones included. */
export const loadAdditions = async (): Promise<DeckAdditions[]> => {
  const [decks, added] = await Promise.all([db.decks.toArray(), db.added.toArray()]);
  return additionsFor(decks, added);
};

/** Remembers the pull request of the cards; one that was changed meanwhile stays unsent. */
export const markSent = (cards: readonly AddedCard[], url: string): Promise<void> =>
  db.transaction('rw', db.added, async () => {
    for (const { deck, number, song } of cards) {
      const now = await db.added.get([deck, number]);
      if (now && !changedFields(now.song, song).length)
        await db.added.update([deck, number], { sent: url });
    }
  });
