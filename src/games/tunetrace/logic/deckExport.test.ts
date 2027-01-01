import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { changesOf } from './changes';
import { exportDeck, exportName, presentCards, regionOf } from './deckExport';
import { parseDeckFiles } from './deckFiles';
import {
  createDeck,
  deleteDeck,
  loadDeckFile,
  loadDecks,
  loadOwnChanges,
  removeCard,
  saveCard,
  saveCorrection,
  saveDecks,
} from './library';
import type { Deck, Song, TextFile } from './types';

const ID = 'zzzz0001';
const NAME = `hitster-de-${ID}.csv`;
const link = (id: string) => `https://youtu.be/${id}?t=1`;
const LINES = [
  '\uFEFFCard#,Artist,"Title",URL,Hashed Info,Youtube-Title,ISRC,Year',
  `00001,X,"One, two",${link('aaaaaaaaaaa')},h1,V1,I1,1990`,
  `2,X,Two,${link('bbbbbbbbbbb')},h2,V2,I2, 1991 `,
  `3,X,Three,${link('ccccccccccc')},h3,V3,I3,1992`,
  '4,X,No video,,h4,V4,I4,1993',
  `5,X,Five,${link('eeeeeeeeeee')},h5,V5,I5,0`,
  `x,"not a card",,,,,,`,
];
const FILE: TextFile = { name: NAME, text: LINES.join('\r\n') };
const LIST: TextFile = { name: 'playlists.csv', text: `File,Game\n${NAME},Invented\n` };

/** What the editor shows of the cards, no matter where it is from. */
const shown = (deck: Deck) =>
  presentCards(deck).map(({ number, song: { title, artist, year, youtubeId } }) => ({
    number,
    title,
    artist,
    year,
    youtubeId,
  }));
const only = async () => (await loadDecks())[0];
const exported = async (region = '') => {
  const deck = await only();
  const changes = changesOf(deck, await loadOwnChanges(deck.id));
  return exportDeck(deck, await loadDeckFile(deck.id), changes, regionOf(deck) ?? region);
};
const added = (number: string, title: string, youtubeId: string) => ({
  deck: ID,
  number,
  deckName: 'Invented',
  song: { title, artist: 'Y', year: '2001', youtubeId },
});

beforeEach(async () => {
  for (const { id } of await loadDecks()) await deleteDeck(id);
});

/** Loads the files on this device, where the deck still is, and on another one. */
async function expectSameAfterLoading(file: TextFile) {
  const before = await only();
  const files = [file, exportName(file.name, before.name!)];
  await saveDecks(parseDeckFiles([file]));
  expect(shown(await only())).toEqual(shown(before));
  expect((await only()).name).toBe(before.name);
  await deleteDeck(before.id);
  await saveDecks(parseDeckFiles(files));
  const after = await only();
  expect(shown(after)).toEqual(shown(before));
  expect(after).toMatchObject({ id: before.id, name: before.name });
  expect(await exported()).toEqual(file);
}

it('exports a loaded deck without a change as the same file', async () => {
  await saveDecks(parseDeckFiles([FILE, LIST]));
  const file = await exported();
  expect(file).toEqual(FILE);
  await expectSameAfterLoading(file);
});

it('changes only the edited cells of a loaded deck', async () => {
  await saveDecks(parseDeckFiles([FILE, LIST]));
  const { cards } = await only();
  const two = cards['00002'];
  await saveCorrection(cards['00001'], { ...cards['00001'], title: 'One, "three"' });
  await saveCorrection(two, { ...two, youtubeId: 'ddddddddddd' });
  await removeCard({ deck: ID, number: '00003' }, cards['00003']);
  await saveCard(added('00004', 'No video', 'fffffffffff'));
  await saveCard(added('00006', 'Six', 'ggggggggggg'));

  const file = await exported();
  const url = (id: string) => `https://www.youtube.com/watch?v=${id}`;
  expect(file.name).toBe(NAME);
  expect(file.text.split('\r\n')).toEqual([
    LINES[0],
    LINES[1].replace('"One, two"', '"One, ""three"""'),
    // What the file says about the old video does not fit the new one.
    `2,X,Two,${url('ddddddddddd')},,,I2, 1991 `,
    `4,Y,No video,${url('fffffffffff')},,,I4,2001`,
    LINES[5],
    LINES[6],
    `6,Y,Six,${url('ggggggggggg')},,,,2001`,
  ]);
  expect(shown(await only()).map(({ number }) => Number(number))).toEqual([1, 2, 4, 5, 6]);
  await expectSameAfterLoading(file);
  // The corrections stay on the device; they would change the deck of the next test.
  for (const song of [cards['00001'], two]) await saveCorrection(song, null);
});

it('exports a created deck, also when it has no code', async () => {
  const songs: Array<[string, Partial<Song>]> = [
    ['00010', { title: 'Ten', artist: 'A "B", C' }],
    ['00002', { title: 'Zwei\nZeilen', artist: 'Ä' }],
  ];
  for (const [id, name] of [
    [ID, NAME],
    ['de', 'hitster-de.csv'],
  ]) {
    await createDeck({ id, name: 'Mine, all mine', region: 'de' });
    for (const [number, part] of songs) {
      const card = added(number, '', 'aaaaaaaaaaa');
      await saveCard({ ...card, deck: id, song: { ...card.song, ...part } });
    }
    const file = await exported();
    expect(file.name).toBe(name);
    expect(file.text).toMatch(/^Card#,Title,Artist,Year,URL,Hashed Info,Youtube-Title\n2,/);
    await expectSameAfterLoading(file);
    await deleteDeck(id);
  }
});

it('exports what it knows of a deck that was loaded without a file', async () => {
  const [deck] = parseDeckFiles([FILE, LIST]);
  await saveDecks([{ ...deck, file: undefined }]);
  expect(regionOf(await only())).toBeUndefined();
  const file = await exported('de');
  expect(file.name).toBe(NAME);
  expect(file.text).toContain('\n4,No video,X,1993,,,\n');
  await expectSameAfterLoading(file);
});

it('takes the region from the deck, its cards or an id that is one', () => {
  const song = { title: 'A', artist: 'B', youtubeId: 'aaaaaaaaaaa' };
  const card = { deck: ID, number: '00001', region: 'nl' };
  const deck: Deck = { id: ID, isOwn: true, cards: { '00001': { ...song, added: card } } };
  expect(regionOf({ ...deck, region: 'de' })).toBe('de');
  expect(regionOf(deck)).toBe('nl');
  expect(regionOf({ id: 'nordics', cards: {} })).toBe('nordics');
  // Of a card with a short code, such as `party/1`.
  expect(regionOf({ id: 'party', isOwn: true, cards: {} })).toBeUndefined();
});
