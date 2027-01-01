import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NothingToChangeError } from '../../../lib/githubForkPr';
import { answer, github, HASH, HEADER, PULL, resetGitHub, VIDEO } from '../testing/fakeGitHub';
import { sendAdditions } from './additionPr';
import { sendCorrection } from './correctionPr';
import type { AddedCard, DeckAdditions, Song } from './types';

const card = (deck: string, number: string): AddedCard => ({
  deck,
  number,
  deckName: 'My edition',
  song: { title: 'Invented', artist: 'Nobody', year: '1990', youtubeId: 'abcdefghijk' },
});
const known: DeckAdditions = {
  deck: 'zzzz0001',
  name: 'Known',
  isNew: false,
  cards: [card('zzzz0001', '00002')],
};
const edition = (...numbers: string[]): DeckAdditions => ({
  deck: 'zzzz0009',
  name: 'My edition',
  region: 'de',
  isNew: true,
  cards: numbers.map((number) => card('zzzz0009', number)),
});

beforeEach(() => {
  resetGitHub();
  vi.stubGlobal('fetch', vi.fn(answer));
});
afterEach(() => vi.unstubAllGlobals());

it('sends cards of a known deck and a new edition as one pull request', async () => {
  const sent = await sendAdditions([known, edition('00012')], 'key');
  expect(sent).toEqual({ url: PULL, cards: [...known.cards, ...edition('00012').cards] });
  expect(github.fork).toEqual({
    'playlists.csv': `${github.collection['playlists.csv']}hitster-de-zzzz0009.csv,My edition\n`,
    'hitster-pl-zzzz0001.csv': `${github.collection['hitster-pl-zzzz0001.csv']}2,Nobody,Invented,${VIDEO},${HASH},Clip,1990\n`,
    'hitster-de-zzzz0009.csv': `Card#,Title,Artist,Year,URL,Hashed Info,Youtube-Title\n12,Invented,Nobody,1990,${VIDEO},${HASH},Clip\n`,
  });
  expect(github.pulls).toMatchObject([{ title: 'Add cards to 2 decks', head: { repo: {} } }]);
  expect(github.pulls[0].body).toContain('New edition: file `hitster-de-zzzz0009.csv`');
});

it('adds the next cards of the edition to the open pull request', async () => {
  await sendAdditions([edition('00012')], 'key');
  await sendAdditions([edition('00013')], 'key');
  expect(github.pulls).toHaveLength(1);
  expect(github.pulls[0].title).toBe('Change several songs and cards');
  expect(github.fork!['hitster-de-zzzz0009.csv'].match(/^\d+/gm)).toEqual(['12', '13']);
  expect(github.fork!['playlists.csv'].match(/zzzz0009/g)).toHaveLength(1);
});

it('opens a new pull request for the same cards only once the first one is closed', async () => {
  await sendAdditions([known, edition('00012')], 'key');
  const sent = { ...github.fork };
  await expect(sendAdditions([known, edition('00012')], 'key')).rejects.toBeInstanceOf(
    NothingToChangeError,
  );
  expect(github.pulls).toHaveLength(1);

  // Closed without being merged: GitHub no longer lists it, and the collection is as before.
  github.pulls = [];
  const { cards } = await sendAdditions([known, edition('00012')], 'key');
  expect(cards).toHaveLength(2);
  expect(github.pulls).toMatchObject([{ title: 'Add cards to 2 decks' }]);
  expect(github.fork).toEqual(sent);
});

it('sends nothing the collection has already, or cannot take', async () => {
  const there = { ...known, cards: [card('zzzz0001', '00001')] };
  await expect(sendAdditions([there], 'key')).rejects.toBeInstanceOf(NothingToChangeError);
  const homemade = { ...edition('00001'), region: undefined };
  await expect(sendAdditions([homemade], 'key')).rejects.toBeInstanceOf(NothingToChangeError);
  expect(github.fork).toBeNull();
});

it('sends a corrected video with its title and hash', async () => {
  const listed: Song = { title: 'T', artist: 'X', year: '1980', youtubeId: 'bcdefghijkl' };
  const song: Song = { ...listed, youtubeId: 'abcdefghijk', original: listed };
  const deck = { id: 'zzzz0001', name: 'Known', cards: { '00001': song } };
  expect(await sendCorrection(song, [deck], 'key')).toBe(PULL);
  expect(github.fork).toEqual({
    ...github.collection,
    'hitster-pl-zzzz0001.csv': `${HEADER}1,X,T,${VIDEO},${HASH},Clip,1980\n`,
  });
});
