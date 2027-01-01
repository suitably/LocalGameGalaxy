/**
 * Imported decks and what the user changed in them on this device (IndexedDB) [ID: GAME-TUNETRACE-LIBRARY]
 */
import Dexie, { type Table } from 'dexie';
import {
  applyCorrections,
  correct,
  changedFields,
  correctionId,
  correctionOf,
  fieldsOf,
  isOtherSong,
  listedSong,
} from './corrections';
import { additionsFor, mergeAdded, songOfCard } from './additions';
import { parseDeckCards } from './deckFiles';
import type { FoundChanges } from './fileChanges';
import { applyRemovals } from './removals';
import type {
  AddedCard,
  Correction,
  CreatedDeck,
  Deck,
  DeckAdditions,
  DeckChanges,
  DeckFile,
  LoadedDeck,
  OwnChanges,
  Removal,
  Song,
  SongCard,
} from './types';

const db = new Dexie('TuneTraceDB') as Dexie & {
  decks: Table<Deck, string>;
  corrections: Table<Correction, string>;
  added: Table<AddedCard, [deck: string, number: string]>;
  removed: Table<Removal, [deck: string, number: string]>;
  /** Videos YouTube refused to play on this device. */
  unplayable: Table<{ id: string }, string>;
  /** The CSV files the decks were read from, apart from them: only an export needs the text. */
  files: Table<DeckFile & { id: string }, string>;
  created: Table<CreatedDeck, string>;
};
// Version 1 (songs and playlists apart) was never released.
db.version(2).stores({ decks: 'id' });
db.version(3).stores({ decks: 'id', corrections: 'id' });
db.version(4).stores({ decks: 'id', corrections: 'id', added: '[deck+number], deck' });
db.version(5).stores({ removed: '[deck+number], deck', unplayable: 'id' });
db.version(6).stores({ files: 'id', created: 'id' });

/** What this device calls the deck; the CSV file of a deck does not have its name. */
async function knownName(id: string): Promise<string | undefined> {
  const listed = await db.decks.get(id);
  if (listed) return listed.name;
  const created = await db.created.get(id);
  return created?.name ?? (await db.added.where('deck').equals(id).first())?.deckName;
}

/** Adds decks; one that is already there is replaced and keeps its name if the new has none. */
export const saveDecks = (decks: readonly LoadedDeck[]): Promise<void> =>
  db.transaction('rw', db.decks, db.files, db.created, db.added, async () => {
    for (const { file, ...deck } of decks) {
      const { id } = deck;
      const name = deck.name ?? (await knownName(id));
      await db.decks.put({ ...deck, ...(name && { name }) });
      if (file) await db.files.put({ id, ...file });
      else await db.files.delete(id);
      await db.created.delete(id);
    }
  });

/** Starts a deck without cards; fails if the user created it before. */
export const createDeck = async (deck: CreatedDeck): Promise<Deck> => {
  await db.created.add(deck);
  return { ...deck, cards: {}, isOwn: true };
};

/** The CSV file a deck was read from; null without one, as for decks loaded before version 6. */
export const loadDeckFile = async (id: string): Promise<DeckFile | null> =>
  (await db.files.get(id)) ?? null;

/** Every deck, by name, with what the user changed. */
export const loadDecks = async (): Promise<Deck[]> => {
  const label = ({ name, id }: Deck) => name ?? id;
  const [decks, corrections, added, removed, created] = await Promise.all([
    db.decks.toArray(),
    db.corrections.toArray(),
    db.added.toArray(),
    db.removed.toArray(),
    db.created.toArray(),
  ]);
  const listed = applyCorrections(applyRemovals(decks, removed), corrections);
  return mergeAdded(listed, added, created).sort((a, b) => label(a).localeCompare(label(b)));
};

/** Decks as they were loaded, with what the user changed on this device. */
export const withOwnChanges = async (decks: readonly Deck[]): Promise<Deck[]> => {
  const ids = decks.map(({ id }) => id);
  const [corrections, added, removed] = await Promise.all([
    db.corrections.toArray(),
    db.added.where('deck').anyOf(ids).toArray(),
    db.removed.where('deck').anyOf(ids).toArray(),
  ]);
  return mergeAdded(applyCorrections(applyRemovals(decks, removed), corrections), added);
};

/** Deletes a deck with the cards the user added to it or took out of it. */
export const deleteDeck = (id: string): Promise<void> =>
  db.transaction('rw', [db.decks, db.files, db.created, db.added, db.removed], async () => {
    await db.decks.delete(id);
    await db.files.delete(id);
    await db.created.delete(id);
    await db.added.where('deck').equals(id).delete();
    await db.removed.where('deck').equals(id).delete();
  });

/** Keeps `song` as the corrected `before`; null goes back to what the list says. */
export const saveCorrection = async (before: Song, song: Song | null): Promise<void> => {
  const listed = listedSong(before);
  if (!song || !changedFields(song, listed).length)
    return db.corrections.delete(correctionId(listed));
  await db.corrections.put(correctionOf(listed, song));
};

/**
 * Keeps a card the user entered and returns its song. One that is already there is replaced; one
 * the deck's list has after all, such as a card taken out before, is back with a corrected song.
 * Another song for a card taken out is no correction, which would change it in every deck: the
 * list's card stays out, and this one takes its place.
 */
export const saveCard = (card: Omit<AddedCard, 'sent'>): Promise<Song> =>
  db.transaction('rw', db.decks, db.corrections, db.added, db.removed, async () => {
    const { deck, number } = card;
    const song = fieldsOf(card.song);
    const listed = (await db.decks.get(deck))?.cards[number];
    const removal = await db.removed.get([deck, number]);
    const isOut = listed !== undefined && removal?.id === correctionId(listed);
    const isReplaced = isOut && isOtherSong(song, listed);
    if (!isReplaced) await db.removed.delete([deck, number]);
    if (!listed || isReplaced) {
      await db.added.put({ ...card, song });
      return songOfCard({ ...card, song });
    }
    await saveCorrection(listed, { ...listed, ...song });
    return changedFields(song, listed).length ? { ...listed, ...song, original: listed } : listed;
  });

/** Corrects `listed` to `song`, except for what the user has corrected on this device already. */
async function takeOverCorrection(listed: Song, song: Song): Promise<void> {
  const now = await db.corrections.get(correctionId(listed));
  const mine = now && correct(listed, now);
  const kept = mine ? changedFields(mine, listed).map((field) => [field, mine[field]]) : [];
  const wanted: Song = { ...song, ...Object.fromEntries(kept) };
  // The same as before, which may have been submitted.
  if (mine && !changedFields(mine, wanted).length) return;
  await db.corrections.put(correctionOf(listed, wanted));
}

/**
 * Replaces a deck that came from a file by the list of the collection, with the changes that were
 * found in the file as changes of the user. Without a list it becomes a deck the user created.
 * What was submitted before and is still the same stays submitted.
 */
export const takeOverChanges = (
  { id, name, region, file }: CreatedDeck & { file: string },
  { text, corrections, added, removed }: FoundChanges,
): Promise<void> =>
  db.transaction(
    'rw',
    [db.decks, db.files, db.created, db.corrections, db.added, db.removed],
    async () => {
      if (text) {
        await db.decks.put({ id, name, ...parseDeckCards(text) });
        await db.files.put({ id, name: file, text, isList: true });
      } else {
        await db.decks.delete(id);
        await db.files.delete(id);
        await db.created.put({ id, name, region });
      }
      for (const { listed, song } of corrections) await takeOverCorrection(listed, song);
      for (const { number, song } of added) {
        const now = await db.added.get([id, number]);
        const isSame = now && !changedFields(now.song, song).length;
        const card = { deck: id, number, region, deckName: name, song: fieldsOf(song) };
        await db.added.put({ ...card, ...(isSame && now.sent && { sent: now.sent }) });
      }
      const before = await db.removed.where('deck').equals(id).toArray();
      // One that had ended could begin again with the other list.
      await db.removed.where('deck').equals(id).delete();
      for (const { number, song } of removed) {
        const removal = { deck: id, number, id: correctionId(song) };
        const now = before.find((r) => r.number === number && r.id === removal.id);
        await db.removed.put(now ?? removal);
      }
    },
  );

/** Takes a card out of a deck; loading the deck again does not bring it back. */
export const removeCard = ({ deck, number }: SongCard, song: Song): Promise<void> =>
  db.transaction('rw', db.added, db.removed, async () => {
    // The user's own card for this number, which the list's one had replaced, must not reappear.
    await db.added.delete([deck, number]);
    if (!song.added) await db.removed.put({ deck, number, id: correctionId(listedSong(song)) });
  });

/** Brings back a card that was taken out. */
export const restoreCard = ({ deck, number }: SongCard): Promise<void> =>
  db.removed.delete([deck, number]);

/** Changes the song of an added card, which then has to be submitted again. */
export const changeAddedCard = async ({ deck, number }: SongCard, song: Song): Promise<void> => {
  await db.added.update([deck, number], { song: fieldsOf(song), sent: undefined });
};

/** Keeps `fixed` (null: what the list says) for the song of a turn; returns it as it plays on. */
export const keepCorrection = async (song: Song, fixed: Song | null): Promise<Song> => {
  if (song.added && fixed) {
    await changeAddedCard(song.added, fixed);
    return fixed;
  }
  await saveCorrection(song, fixed);
  const listed = listedSong(song);
  return fixed ? { ...fixed, original: listed } : listed;
};

/** The added cards the collection can take, sent ones included. */
export const loadAdditions = async (): Promise<DeckAdditions[]> => {
  const [decks, added] = await Promise.all([db.decks.toArray(), db.added.toArray()]);
  return additionsFor(decks, added);
};

/** What the user changed on this device: every corrected song, and the cards of `deck`. */
export const loadOwnChanges = (deck: string): Promise<OwnChanges> =>
  db.transaction('r', db.corrections, db.added, db.removed, async () => ({
    corrections: await db.corrections.toArray(),
    added: await db.added.where('deck').equals(deck).toArray(),
    removals: await db.removed.where('deck').equals(deck).toArray(),
  }));

/** Remembers the pull request of the changes; one that was changed meanwhile stays unsent. */
export const markSent = (
  {
    corrections = [],
    cards = [],
    removals = [],
  }: Partial<Pick<DeckChanges, 'corrections' | 'cards' | 'removals'>>,
  url: string,
): Promise<void> =>
  db.transaction('rw', db.corrections, db.added, db.removed, async () => {
    for (const { id, song } of corrections) {
      const now = await db.corrections.get(id);
      if (now && !changedFields(now.song, song).length)
        await db.corrections.update(id, { sent: url });
    }
    for (const { deck, number, id } of removals) {
      const now = await db.removed.get([deck, number]);
      if (now?.id === id) await db.removed.update([deck, number], { sent: url });
    }
    for (const { deck, number, song } of cards) {
      const now = await db.added.get([deck, number]);
      if (now && !changedFields(now.song, song).length)
        await db.added.update([deck, number], { sent: url });
    }
  });

/** Remembers whether YouTube plays a video here; it depends on the country and changes. */
export const rememberPlayable = async (id: string, isPlayable: boolean): Promise<void> => {
  if (isPlayable) await db.unplayable.delete(id);
  else await db.unplayable.put({ id });
};

/** The videos that did not play the last time they were tried on this device. */
export const loadUnplayable = async (): Promise<Set<string>> =>
  new Set(await db.unplayable.toCollection().primaryKeys());
