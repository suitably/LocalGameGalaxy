import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { expect, it } from 'vitest';
import type { Deck } from './types';

it('opens the decks of the released version 2 and keeps corrections next to them', async () => {
  const song = { title: 'A', artist: 'X', year: '1990', youtubeId: 'abcdefghijk' };
  const deck: Deck = { id: 'a', name: 'First', cards: { '00001': song } };
  const old = new Dexie('TuneTraceDB');
  old.version(2).stores({ decks: 'id' });
  await old.table('decks').put(deck);
  old.close();

  const { loadDecks, saveCorrection } = await import('./library');
  expect(await loadDecks()).toEqual([deck]);
  await saveCorrection(song, { ...song, year: '1985' });
  expect((await loadDecks())[0].cards['00001']).toMatchObject({ year: '1985', original: song });
});
