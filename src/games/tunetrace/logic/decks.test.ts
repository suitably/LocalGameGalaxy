import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseCsv } from './csv';
import { groupByRegion, suggestedDecks, toggleDecks } from './deckChoice';
import { parseCatalogue, parseDeckCards, parseDeckCsv, parseDeckFiles } from './deckFiles';
import { fetchCatalogue, fetchDecks } from './deckSource';
import { deleteDeck, loadDecks, saveDecks } from './library';

const CATALOGUE =
  'File,Game\r\nhitster-nl.csv,Netherlands\nhitster-de-aaaa0007.csv,Schlager \nhitster-de.csv,\n../evil.csv,Evil\n';
const url = (id: string) => `https://www.youtube.com/watch?v=${id}`;
const DECK = `Card#,Artist,Title,URL,Hashed Info,Year
1,Nena,"99, ""Luftballons""",${url('Fpu5a0Bl8eY')},x,1983
2,Someone,Broken link,${url('short')},x,1990
3,Someone,No link,,x,1990
4,Someone,No year,${url('abcdefghijk')},x,0
`;
const CARDS = {
  '00001': { title: '99, "Luftballons"', artist: 'Nena', year: '1983', youtubeId: 'Fpu5a0Bl8eY' },
  '00004': { title: 'No year', artist: 'Someone', youtubeId: 'abcdefghijk' },
};

/** Listed, but nothing can play them. */
const INCOMPLETE = {
  '00002': { title: 'Broken link', artist: 'Someone', year: '1990', youtubeId: '' },
  '00003': { title: 'No link', artist: 'Someone', year: '1990', youtubeId: '' },
};

afterEach(() => vi.unstubAllGlobals());

it('reads CSV with quotes, line breaks in fields and empty ends', () => {
  expect(parseCsv('\uFEFFa,"b\nc",\r\n\r\n"d""e",,f')).toEqual([
    ['a', 'b\nc', ''],
    ['d"e', '', 'f'],
  ]);
  expect(() => parseCsv('a,"never closed')).toThrow('Broken CSV');
});

it('lists the decks of the collection and skips other files', () => {
  expect(parseCatalogue(CATALOGUE)).toEqual([
    { id: 'nl', region: 'nl', file: 'hitster-nl.csv', name: 'Netherlands' },
    { id: 'aaaa0007', region: 'de', file: 'hitster-de-aaaa0007.csv', name: 'Schlager' },
    { id: 'de', region: 'de', file: 'hitster-de.csv', name: 'de' },
  ]);
});

it('reads the cards of a deck and keeps those without a video apart', () => {
  expect(parseDeckCsv(DECK)).toEqual(CARDS);
  expect(parseDeckCards(DECK)).toEqual({ cards: CARDS, incomplete: INCOMPLETE });
});

describe('files', () => {
  it('takes CSV files, with their names when the catalogue is there too', () => {
    const deck = { name: 'hitster-de-aaaa0007.csv', text: DECK };
    const loaded = { id: 'aaaa0007', cards: CARDS, incomplete: INCOMPLETE, file: deck };
    expect(parseDeckFiles([deck])).toEqual([loaded]);
    // The second download of the same file.
    expect(parseDeckFiles([{ ...deck, name: 'hitster-de-aaaa0007 (1).csv' }])).toEqual([loaded]);
    expect(parseDeckFiles([deck, { name: 'playlists.csv', text: CATALOGUE }])).toEqual([
      { ...loaded, name: 'Schlager' },
    ]);
  });

  it('takes a deck that has only cards without a video', () => {
    const deck = { name: 'hitster-de-aaaa0007.csv', text: 'Card#,Title,URL\n3,No link,\n' };
    expect(parseDeckFiles([deck])).toMatchObject([{ cards: {}, incomplete: { '00003': {} } }]);
    expect(parseDeckFiles([{ ...deck, text: 'Card#,Title,URL\n' }])).toEqual([]);
  });

  it('takes the two JSON files of TuneTrace together', () => {
    const songs = [
      { id: 1, titel: 'One', interpret: 'A', jahr: '1984', typ: 'Band', youtube_id: 'abcdefghijk' },
      { id: 2, titel: 'Two', interpret: 'A', jahr: '', youtube_id: '../evil' },
    ];
    const lists = [
      { sku: 'AAAA0002', playlistName: '', songs: { '00001': 1, 2: 2, x: 1 } },
      { sku: 'a/b', songs: { 1: 1 } },
      { sku: 'a1' },
    ];
    const files = [lists, songs].map((data, i) => ({
      name: `${i}.json`,
      // As some editors write it.
      text: `\uFEFF${JSON.stringify(data)}`,
    }));
    const song = {
      title: 'One',
      artist: 'A',
      year: '1984',
      artistType: 'Band',
      youtubeId: 'abcdefghijk',
    };
    expect(parseDeckFiles(files)).toEqual([
      {
        id: 'de',
        cards: { '00001': song },
        incomplete: { '00002': { title: 'Two', artist: 'A', youtubeId: '' } },
      },
    ]);
    expect(parseDeckFiles([files[0], { name: 'x.json', text: '{}' }])).toEqual([]);
    expect(() => parseDeckFiles([{ name: 'x.json', text: 'no json' }])).toThrow();
  });
});

describe('online collection', () => {
  const serve = (files: Record<string, string>) =>
    vi.stubGlobal('fetch', async (address: string) => {
      const text = files[address.split('/').at(-1)!];
      return new Response(text ?? 'missing', { status: text === undefined ? 404 : 200 });
    });

  it('loads the chosen decks and names those that failed', async () => {
    serve({
      'playlists.csv': CATALOGUE,
      'hitster-de-aaaa0007.csv': `\uFEFF${DECK}`,
      'hitster-nl.csv': 'Card#\n',
    });
    const { decks, failed } = await fetchDecks(await fetchCatalogue());
    const file = { isList: true, name: 'hitster-de-aaaa0007.csv', text: `\uFEFF${DECK}` };
    expect(decks).toEqual([
      { id: 'aaaa0007', name: 'Schlager', cards: CARDS, incomplete: INCOMPLETE, file },
    ]);
    expect(failed.map((offer) => offer.id)).toEqual(['nl', 'de']);
  });

  it('fails without a list', async () => {
    serve({ 'playlists.csv': 'File,Game\n' });
    await expect(fetchCatalogue()).rejects.toThrow('empty');
    serve({});
    await expect(fetchCatalogue()).rejects.toThrow('404');
  });
});

it('puts the own country first and ticks its new decks', () => {
  const offers = parseCatalogue(CATALOGUE);
  expect(groupByRegion(offers, 'de').map((g) => g.region)).toEqual(['de', 'nl']);
  expect(groupByRegion(offers, 'en').map((g) => g.region)).toEqual(['nl', 'de']);
  const ticked = suggestedDecks(offers, 'de', new Set(['aaaa0007']));
  expect([...ticked]).toEqual(['de']);
  expect([...toggleDecks(ticked, ['nl', 'de'], true)].sort()).toEqual(['de', 'nl']);
  expect([...toggleDecks(ticked, ['de'], false)]).toEqual([]);
});

it('keeps, replaces and deletes decks', async () => {
  await saveDecks([
    { id: 'a', cards: {} },
    { id: 'b', cards: {} },
  ]);
  await saveDecks([{ id: 'a', name: 'New', cards: CARDS }]);
  await deleteDeck('b');
  expect(await loadDecks()).toEqual([{ id: 'a', name: 'New', cards: CARDS }]);
});
