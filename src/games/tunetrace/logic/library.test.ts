import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, expect, it, vi } from 'vitest';
import type { AddedCard, Deck } from './types';

const song = { title: 'A', artist: 'X', year: '1990', youtubeId: 'abcdefghijk' };
const deck: Deck = { id: 'a', name: 'First', cards: { '00001': song } };
const card: AddedCard = {
  deck: 'a',
  number: '00002',
  region: 'de',
  deckName: 'First',
  song: { title: 'B', artist: 'Y', year: '2001', youtubeId: 'bcdefghijkl' },
};
const addedSong = {
  ...card.song,
  added: { deck: 'a', number: '00002', region: 'de' },
};

beforeEach(async () => {
  vi.resetModules();
  await Dexie.delete('TuneTraceDB');
});

it('opens the decks of version 2 and keeps corrections next to them', async () => {
  const old = new Dexie('TuneTraceDB');
  old.version(2).stores({ decks: 'id' });
  await old.table('decks').put(deck);
  old.close();

  const { loadDecks, saveCorrection } = await import('./library');
  expect(await loadDecks()).toEqual([deck]);
  await saveCorrection(song, { ...song, year: '1985' });
  expect((await loadDecks())[0].cards['00001']).toMatchObject({ year: '1985', original: song });
});

it('opens the decks and corrections of version 3 and keeps added cards next to them', async () => {
  const old = new Dexie('TuneTraceDB');
  old.version(3).stores({ decks: 'id', corrections: 'id' });
  await old.table('decks').put(deck);
  const fixed = { ...song, year: '1985' };
  await old.table('corrections').put({ id: 'abcdefghijk A', song: fixed, listed: song });
  old.close();

  const { loadDecks, saveCard } = await import('./library');
  const corrected = { ...fixed, original: song };
  expect(await loadDecks()).toEqual([{ ...deck, cards: { '00001': corrected } }]);
  await saveCard(card);
  expect(await loadDecks()).toEqual([
    { ...deck, cards: { '00001': corrected, '00002': addedSong } },
  ]);
});

it('neither loses nor doubles an added card when its deck is loaded later', async () => {
  const { loadAdditions, loadDecks, saveCard, saveDecks, withOwnChanges } =
    await import('./library');
  await saveCard(card);
  expect(await loadDecks()).toEqual([
    { id: 'a', name: 'First', isOwn: true, cards: { '00002': addedSong } },
  ]);

  await saveDecks([deck]);
  const both = { ...deck, cards: { '00001': song, '00002': addedSong } };
  expect(await loadDecks()).toEqual([both]);
  expect(await withOwnChanges([deck])).toEqual([both]);
  expect(await withOwnChanges([{ ...deck, id: 'b' }])).toEqual([{ ...deck, id: 'b' }]);
  expect(await loadAdditions()).toMatchObject([{ isNew: false, cards: [card] }]);

  // The collection has the card by now: its song counts, and there is nothing to submit.
  const listed = { ...song, title: 'B (official)' };
  await saveDecks([{ ...deck, cards: { '00001': song, '00002': listed } }]);
  expect((await loadDecks())[0].cards).toEqual({ '00001': song, '00002': listed });
  expect(await loadAdditions()).toEqual([]);
});

it('remembers what was submitted until the song is changed', async () => {
  const { changeAddedCard, loadAdditions, markSent, saveCard } = await import('./library');
  const cards = async () => (await loadAdditions())[0].cards;
  await saveCard(card);
  const before = await cards();
  await markSent({ cards: before }, 'https://github.com/o/r/pull/1');
  expect((await cards())[0].sent).toBe('https://github.com/o/r/pull/1');

  await changeAddedCard(card, { ...card.song, year: '2002' });
  expect((await cards())[0]).toMatchObject({ song: { year: '2002' } });
  expect((await cards())[0].sent).toBeUndefined();
  // Changed while the older song was on its way.
  await markSent({ cards: before }, 'https://github.com/o/r/pull/1');
  expect((await cards())[0].sent).toBeUndefined();
});

it('opens the changes of version 5, which knew no submitted corrections and removals', async () => {
  const old = new Dexie('TuneTraceDB');
  old.version(4).stores({ decks: 'id', corrections: 'id', added: '[deck+number], deck' });
  old.version(5).stores({ removed: '[deck+number], deck', unplayable: 'id' });
  const third = { title: 'C', artist: 'Z', year: '1970', youtubeId: 'cdefghijklm' };
  const fixed = { ...song, year: '1985' };
  const own = {
    corrections: [{ id: 'abcdefghijk A', song: fixed, listed: song }],
    added: [{ ...card, sent: 'https://github.com/o/r/pull/1' }],
    removals: [{ deck: 'a', number: '00003', id: 'cdefghijklm C' }],
  };
  await old.table('decks').put({ ...deck, cards: { '00001': song, '00003': third } });
  await old.table('corrections').put(own.corrections[0]);
  await old.table('added').put(own.added[0]);
  await old.table('removed').put(own.removals[0]);
  old.close();

  const { loadDecks, loadOwnChanges, markSent, removeCard, restoreCard, saveCorrection } =
    await import('./library');
  const decks = [
    {
      ...deck,
      cards: { '00001': { ...fixed, original: song }, '00002': addedSong },
      removed: { '00003': third },
    },
  ];
  expect(await loadDecks()).toEqual(decks);
  expect(await loadOwnChanges('a')).toEqual(own);
  expect(await loadOwnChanges('b')).toEqual({ ...own, added: [], removals: [] });

  const removals = [{ ...own.removals[0], song: third }];
  const sent = 'https://github.com/o/r/pull/2';
  await markSent({ corrections: own.corrections, removals }, sent);
  expect(await loadOwnChanges('a')).toEqual({
    corrections: [{ ...own.corrections[0], sent }],
    added: own.added,
    removals: [{ ...own.removals[0], sent }],
  });
  expect(await loadDecks()).toEqual(decks);

  // Another change is a new one, also when the older one arrives only now.
  await saveCorrection(song, { ...song, year: '1986' });
  await restoreCard({ deck: 'a', number: '00003' });
  await markSent({ corrections: own.corrections, removals }, sent);
  await removeCard({ deck: 'a', number: '00003' }, third);
  const now = await loadOwnChanges('a');
  expect(now.corrections[0]).not.toHaveProperty('sent');
  expect(now.removals).toEqual(own.removals);
});

it('opens the decks of version 5, which kept no files, and keeps created decks next to them', async () => {
  const old = new Dexie('TuneTraceDB');
  old.version(4).stores({ decks: 'id', corrections: 'id', added: '[deck+number], deck' });
  old.version(5).stores({ removed: '[deck+number], deck', unplayable: 'id' });
  await old.table('decks').put(deck);
  await old.table('added').put(card);
  await old.table('added').put({ ...card, deck: 'c', deckName: 'Scanned' });
  await old.table('unplayable').put({ id: 'bcdefghijkl' });
  old.close();

  const { createDeck, deleteDeck, loadDeckFile, loadDecks, loadUnplayable, saveCard } =
    await import('./library');
  const before = [
    { ...deck, cards: { '00001': song, '00002': addedSong } },
    {
      id: 'c',
      name: 'Scanned',
      isOwn: true,
      cards: { '00002': { ...addedSong, added: { ...addedSong.added, deck: 'c' } } },
    },
  ];
  expect(await loadDecks()).toEqual(before);
  expect(await loadUnplayable()).toEqual(new Set(['bcdefghijkl']));
  expect(await loadDeckFile('a')).toBeNull();

  const created = { id: 'b', name: 'New', region: 'de' };
  const empty = { ...created, cards: {}, isOwn: true };
  expect(await createDeck(created)).toEqual(empty);
  await expect(createDeck(created)).rejects.toThrow();
  expect(await loadDecks()).toEqual([before[0], empty, before[1]]);
  await saveCard({ ...card, deck: 'b', deckName: 'New' });
  expect((await loadDecks())[1]).toMatchObject({ ...created, cards: { '00002': card.song } });
  await deleteDeck('b');
  expect(await loadDecks()).toEqual(before);
});

it('keeps the file of a deck while it is there, and the name when a new file has none', async () => {
  const { createDeck, deleteDeck, loadDeckFile, loadDecks, saveDecks } = await import('./library');
  const file = { name: 'hitster-de-a.csv', text: 'Card#\n' };
  const nameless = { id: 'a', cards: deck.cards };
  await saveDecks([{ ...deck, file }]);
  expect(await loadDecks()).toEqual([deck]);
  expect(await loadDeckFile('a')).toMatchObject(file);
  // From the JSON files: the CSV file is about an older list.
  await saveDecks([nameless]);
  expect(await loadDecks()).toEqual([deck]);
  expect(await loadDeckFile('a')).toBeNull();

  await saveDecks([{ ...deck, file }]);
  await deleteDeck('a');
  expect(await loadDeckFile('a')).toBeNull();
  await saveDecks([nameless]);
  expect(await loadDecks()).toEqual([nameless]);

  await createDeck({ id: 'b', name: 'New', region: 'de' });
  await saveDecks([{ ...nameless, id: 'b' }]);
  expect((await loadDecks())[1]).toEqual({ ...deck, id: 'b', name: 'New' });
});

it('deletes a deck together with the cards added to it', async () => {
  const { deleteDeck, loadDecks, saveCard, saveDecks } = await import('./library');
  await saveDecks([deck]);
  await saveCard(card);
  await saveCard({ ...card, deck: 'b', deckName: 'Second' });
  await deleteDeck('a');
  expect((await loadDecks()).map(({ id }) => id)).toEqual(['b']);
});

it('opens version 4 and keeps a card out of its deck, also when the deck is loaded again', async () => {
  const old = new Dexie('TuneTraceDB');
  old.version(4).stores({ decks: 'id', corrections: 'id', added: '[deck+number], deck' });
  const other = { title: 'C', artist: 'Z', youtubeId: '' };
  const both = { ...deck, incomplete: { '00003': other } };
  await old.table('decks').put(both);
  await old.table('added').put(card);
  old.close();

  const { deleteDeck, loadDecks, removeCard, restoreCard, saveDecks, withOwnChanges } =
    await import('./library');
  const cards = { '00001': song, '00002': addedSong };
  expect(await loadDecks()).toEqual([{ ...both, cards }]);

  await removeCard({ deck: 'a', number: '00001' }, song);
  await removeCard({ deck: 'a', number: '00003' }, other);
  await saveDecks([both]);
  const without = {
    ...deck,
    cards: { '00002': addedSong },
    incomplete: {},
    removed: { '00001': song, '00003': other },
  };
  expect(await loadDecks()).toEqual([without]);
  expect(await withOwnChanges([both])).toEqual([without]);

  // The list has another song for the card by now, so the removal was about something else.
  const mended = { ...song, title: 'Other' };
  await saveDecks([{ ...both, cards: { '00001': mended } }]);
  expect((await loadDecks())[0].cards['00001']).toEqual(mended);
  await saveDecks([both]);
  await restoreCard({ deck: 'a', number: '00001' });
  expect((await loadDecks())[0]).toEqual({
    ...both,
    cards,
    incomplete: {},
    removed: { '00003': other },
  });

  await deleteDeck('a');
  await saveDecks([both]);
  expect(await loadDecks()).toEqual([both]);
});

it('deletes an added card for good, also one the list had replaced', async () => {
  const { loadDecks, removeCard, restoreCard, saveCard, saveDecks } = await import('./library');
  const listed = { ...song, title: 'Listed' };
  await saveCard(card);
  await saveDecks([{ ...deck, cards: { '00002': listed } }]);
  await removeCard(card, listed);
  expect((await loadDecks())[0].cards).toEqual({});
  await restoreCard(card);
  expect((await loadDecks())[0].cards).toEqual({ '00002': listed });

  await saveDecks([deck]);
  await saveCard(card);
  await removeCard(card, addedSong);
  expect(await loadDecks()).toEqual([deck]);
});

it('corrects a card of the list when it is entered again after it was taken out', async () => {
  const { loadAdditions, loadDecks, removeCard, saveCard, saveDecks } = await import('./library');
  await saveDecks([deck]);
  await removeCard({ deck: 'a', number: '00001' }, song);
  const again = { ...card, number: '00001', song: { ...song, year: '1985' } };
  const corrected = { ...song, year: '1985', original: song };
  expect(await saveCard(again)).toEqual(corrected);
  expect(await loadDecks()).toEqual([{ ...deck, cards: { '00001': corrected } }]);
  expect(await loadAdditions()).toEqual([]);
  expect(await saveCard({ ...again, song })).toEqual(song);
  expect(await loadDecks()).toEqual([deck]);
});

it('leaves other decks alone when another song is entered for a card that was taken out', async () => {
  const { deleteDeck, loadAdditions, loadDecks, removeCard, saveCard, saveDecks } =
    await import('./library');
  const second = { ...deck, id: 'b', name: 'Second' };
  await saveDecks([deck, second]);
  await removeCard({ deck: 'a', number: '00001' }, song);
  const other = { ...card, number: '00001' };
  const entered = { ...card.song, added: { deck: 'a', number: '00001', region: card.region } };
  expect(await saveCard(other)).toEqual(entered);
  expect(await loadDecks()).toEqual([
    { ...deck, cards: { '00001': entered }, removed: { '00001': song } },
    second,
  ]);
  // The collection's file has a card with this number.
  expect(await loadAdditions()).toEqual([]);

  // Without it the card is still taken out.
  await removeCard(other, entered);
  expect((await loadDecks())[0]).toEqual({ ...deck, cards: {}, removed: { '00001': song } });
  await deleteDeck('b');
});

it('remembers a video that did not play until it plays', async () => {
  const { loadUnplayable, rememberPlayable } = await import('./library');
  await rememberPlayable('abcdefghijk', false);
  await rememberPlayable('bcdefghijkl', false);
  await rememberPlayable('abcdefghijk', true);
  expect(await loadUnplayable()).toEqual(new Set(['bcdefghijkl']));
});
