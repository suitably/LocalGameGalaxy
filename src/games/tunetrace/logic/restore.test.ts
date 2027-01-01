import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { answer, github, HEADER, PULL, resetGitHub } from '../testing/fakeGitHub';
import { sendChanges } from './changePr';
import { allChanges, changesOf } from './changes';
import { exportDeck, exportName, regionOf } from './deckExport';
import { parseDeckFiles } from './deckFiles';
import { fetchDecks } from './deckSource';
import {
  createDeck,
  deleteDeck,
  loadDeckFile,
  loadDecks,
  loadOwnChanges,
  markSent,
  removeCard,
  saveCard,
  saveCorrection,
} from './library';
import { compareDeck, storeDecks } from './restore';
import type { Song, TextFile } from './types';

const ID = 'zzzz0009';
const FILE = `hitster-nl-${ID}.csv`;
const A: Song = { title: 'A', artist: 'X', year: '1990', youtubeId: 'aaaaaaaaaaa' };
const B: Song = { title: 'B', artist: 'X', year: '1991', youtubeId: 'bbbbbbbbbbb' };
const C: Song = { title: 'C', artist: 'X', year: '1992', youtubeId: 'ccccccccccc' };
const D: Song = { title: 'D', artist: 'X', year: '1993', youtubeId: 'ddddddddddd' };
const row = (number: number, { title, artist, year, youtubeId }: Song) =>
  `${number},${artist},${title},https://youtu.be/${youtubeId},h${number},V${number},${year}\n`;
const OFFER = { id: ID, name: 'Mine', region: 'nl', file: FILE };
const list = (...songs: Song[]) => HEADER + songs.map((song, i) => row(i + 1, song)).join('');
const card = (number: string, song: Song) => ({
  deck: ID,
  number,
  region: 'nl',
  deckName: 'Mine',
  song,
});

const deck = async () => (await loadDecks()).find(({ id }) => id === ID)!;
const changes = async () => changesOf(await deck(), await loadOwnChanges(ID));
/** The files of an export: the cards and the name. */
const exported = async (): Promise<TextFile[]> => {
  const now = await deck();
  const file = exportDeck(now, await loadDeckFile(ID), await changes(), regionOf(now)!);
  return [file, exportName(file.name, now.name!)];
};
/** As a device on which the game was never opened. */
const emptyDevice = async () => {
  for (const { id } of await loadDecks()) await deleteDeck(id);
  for (const { listed } of (await loadOwnChanges(ID)).corrections)
    await saveCorrection(listed, null);
};
const inCollection = (...versions: string[]) => {
  github.collection['playlists.csv'] += `${FILE},Mine\n`;
  github.collection[FILE] = versions.at(-1)!;
  github.history[FILE] = versions.slice(0, -1);
};

beforeEach(async () => {
  await emptyDevice();
  resetGitHub();
  vi.stubGlobal('fetch', vi.fn(answer));
});

it('submits a created deck as a new edition after its export was loaded on an empty device', async () => {
  await createDeck({ id: ID, name: 'Mine', region: 'nl' });
  await saveCard(card('00001', A));
  await saveCard(card('00002', B));
  const before = await deck();
  const files = await exported();
  await emptyDevice();
  await storeDecks(parseDeckFiles(files));
  expect(allChanges(await changes())).toEqual([]);

  expect(await compareDeck(await deck())).toBe(2);
  expect(await deck()).toEqual(before);
  const found = await changes();
  expect(found).toMatchObject({ name: 'Mine', region: 'nl', isNew: true });
  const sent = await sendChanges(found, await loadDecks(), 'key');
  expect(sent).toMatchObject({ url: PULL, changes: { cards: [{}, {}] } });
  expect(github.fork!['playlists.csv']).toContain(`\n${FILE},Mine\n`);
  expect(Object.keys(parseDeckFiles([{ name: FILE, text: github.fork![FILE] }])[0].cards)).toEqual([
    '00001',
    '00002',
  ]);
});

it('asks for the name of a new edition that was loaded without it', async () => {
  await storeDecks(parseDeckFiles([{ name: FILE, text: list(A) }]));
  const before = await deck();
  expect(await compareDeck(before)).toBeNull();
  expect(await deck()).toEqual(before);
  expect(await compareDeck(before, 'Typed')).toBe(1);
  expect(await changes()).toMatchObject({
    name: 'Typed',
    isNew: true,
    cards: [{ number: '00001' }],
  });
});

it('submits only the changes of the user, not those of the collection', async () => {
  const old = list(A, B, C);
  inCollection(old);
  await storeDecks((await fetchDecks([OFFER])).decks);
  await saveCorrection(A, { ...A, year: '1985' });
  await removeCard({ deck: ID, number: '00002' }, B);
  await saveCard(card('00005', D));
  const files = await exported();
  await emptyDevice();

  // Meanwhile the collection has corrected card 3 and added card 4.
  const now = list(
    A,
    B,
    { ...C, year: '1970' },
    { ...D, title: 'Theirs', youtubeId: 'eeeeeeeeeee' },
  );
  github.history[FILE] = [old];
  github.collection[FILE] = now;
  await storeDecks(parseDeckFiles(files));
  expect(await compareDeck(await deck())).toBe(3);
  const found = await changes();
  expect(found).toMatchObject({
    isNew: false,
    corrections: [{ listed: A, song: { year: '1985' } }],
    cards: [{ number: '00005', song: D }],
    removals: [{ number: '00002' }],
  });
  await sendChanges(found, await loadDecks(), 'key');
  const video = `https://www.youtube.com/watch?v=${D.youtubeId}`;
  expect(github.fork![FILE].split('\n').map((line) => line.split(',Clip')[0])).toEqual([
    HEADER.trim(),
    row(1, { ...A, year: '1985' }).trim(),
    ...now.split('\n').slice(3, 5),
    expect.stringContaining(`5,X,D,${video},`),
    '',
  ]);
  // It is the collection's list now, and an export has the same changes.
  expect(await loadDeckFile(ID)).toMatchObject({ name: FILE, text: now, isList: true });
});

it('keeps the changes when the export is loaded where the deck still is', async () => {
  await createDeck({ id: ID, name: 'Mine', region: 'nl' });
  await saveCard(card('00001', A));
  const pull = { sent: 'https://github.com/o/r/pull/1' };
  await markSent(await changes(), pull.sent);
  const [file, name] = await exported();
  const before = await changes();
  await storeDecks(parseDeckFiles([file]));
  expect(await changes()).toEqual(before);
  expect(before.cards).toMatchObject([pull]);

  // An older export is another list, in which the same changes can be found.
  await saveCard(card('00002', B));
  await storeDecks(parseDeckFiles([file, name]));
  expect((await deck()).isOwn).toBeUndefined();
  expect(await compareDeck(await deck())).toBe(2);
  expect((await changes()).cards).toMatchObject([pull, { number: '00002' }]);

  // The list of the collection always replaces the deck: it has the card by now.
  inCollection((await exported())[0].text);
  await storeDecks((await fetchDecks([OFFER])).decks);
  expect(allChanges(await changes())).toEqual([]);
});

it('keeps what was corrected on this device over what the file says', async () => {
  inCollection(list(A, B, C, D));
  await saveCorrection(A, { ...A, year: '1986' });
  await saveCorrection(B, { ...B, year: '1987' });
  await markSent({ corrections: (await loadOwnChanges(ID)).corrections }, PULL);
  const file = list({ ...A, year: '1985', artist: 'Y' }, { ...B, year: '1987' }, C, D);
  await storeDecks(parseDeckFiles([{ name: FILE, text: file }]));
  await compareDeck(await deck());
  const { corrections } = await changes();
  expect(corrections.map(({ song, sent }) => [song.artist, song.year, sent])).toEqual([
    ['Y', '1986', undefined],
    ['X', '1987', PULL],
  ]);
});

it('keeps a removal on this device that makes the deck look like an older list', async () => {
  // Card 3 came in a version of its own, so that the deck without it is the first version.
  inCollection(list(A, B), list(A, B, C));
  await storeDecks(parseDeckFiles([{ name: FILE, text: list(A, B, C) }]));
  await removeCard({ deck: ID, number: '00003' }, C);
  await markSent({ removals: (await changes()).removals }, PULL);
  expect(await compareDeck(await deck())).toBe(1);
  expect(await changes()).toMatchObject({ removals: [{ number: '00003', sent: PULL }] });
  expect((await deck()).cards).not.toHaveProperty('00003');
});

it('keeps what is changed while the collection is read', async () => {
  inCollection(list(A, B, C));
  await storeDecks(parseDeckFiles([{ name: FILE, text: list(A, B, C) }]));
  await saveCard(card('00004', D));
  const before = await deck();
  let isChanged = false;
  vi.stubGlobal('fetch', async (address: string) => {
    if (!isChanged) {
      isChanged = true;
      await saveCard(card('00004', { ...D, year: '1999' }));
      await removeCard({ deck: ID, number: '00002' }, B);
    }
    return answer(address);
  });
  expect(await compareDeck(before)).toBe(2);
  expect(await changes()).toMatchObject({
    cards: [{ number: '00004', song: { year: '1999' } }],
    removals: [{ number: '00002' }],
  });
});

it('does not bring back a deck that is deleted while the collection is read', async () => {
  inCollection(list(A));
  await storeDecks(parseDeckFiles([{ name: FILE, text: list(A) }]));
  const before = await deck();
  vi.stubGlobal('fetch', async (address: string) => {
    await deleteDeck(ID);
    return answer(address);
  });
  await expect(compareDeck(before)).rejects.toThrow('no file to compare');
  expect(await deck()).toBeUndefined();
});

it('changes nothing when the collection cannot be read', async () => {
  await storeDecks(parseDeckFiles([{ name: FILE, text: list(A) }]));
  inCollection(list(B), list(A));
  const before = await deck();
  vi.stubGlobal('fetch', (address: string) =>
    address.includes('/0/') ? Promise.resolve(new Response('', { status: 500 })) : answer(address),
  );
  await expect(compareDeck(before)).rejects.toThrow('HTTP 500');
  expect(await deck()).toEqual(before);
  expect(await loadDeckFile(ID)).not.toHaveProperty('isList');
});
