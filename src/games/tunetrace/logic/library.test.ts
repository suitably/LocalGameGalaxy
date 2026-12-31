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

  const { loadDecks, saveAddedCard } = await import('./library');
  const corrected = { ...fixed, original: song };
  expect(await loadDecks()).toEqual([{ ...deck, cards: { '00001': corrected } }]);
  await saveAddedCard(card);
  expect(await loadDecks()).toEqual([
    { ...deck, cards: { '00001': corrected, '00002': addedSong } },
  ]);
});

it('neither loses nor doubles an added card when its deck is loaded later', async () => {
  const { loadAdditions, loadDecks, saveAddedCard, saveDecks, withOwnChanges } =
    await import('./library');
  await saveAddedCard(card);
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
  const { changeAddedCard, loadAdditions, markSent, saveAddedCard } = await import('./library');
  const cards = async () => (await loadAdditions())[0].cards;
  await saveAddedCard(card);
  const before = await cards();
  await markSent(before, 'https://github.com/o/r/pull/1');
  expect((await cards())[0].sent).toBe('https://github.com/o/r/pull/1');

  await changeAddedCard(card, { ...card.song, year: '2002' });
  expect((await cards())[0]).toMatchObject({ song: { year: '2002' } });
  expect((await cards())[0].sent).toBeUndefined();
  // Changed while the older song was on its way.
  await markSent(before, 'https://github.com/o/r/pull/1');
  expect((await cards())[0].sent).toBeUndefined();
});

it('deletes a deck together with the cards added to it', async () => {
  const { deleteDeck, loadDecks, saveAddedCard, saveDecks } = await import('./library');
  await saveDecks([deck]);
  await saveAddedCard(card);
  await saveAddedCard({ ...card, deck: 'b', deckName: 'Second' });
  await deleteDeck('a');
  expect((await loadDecks()).map(({ id }) => id)).toEqual(['b']);
});
