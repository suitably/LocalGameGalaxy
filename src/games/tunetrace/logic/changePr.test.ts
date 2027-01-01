import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NothingToChangeError } from '../../../lib/githubForkPr';
import { answer, github, HASH, HEADER, PULL, resetGitHub, VIDEO } from '../testing/fakeGitHub';
import { sendAdditions } from './additionPr';
import { sendChanges } from './changePr';
import { correctionId, correctionOf } from './corrections';
import type { Deck, DeckChanges, Song } from './types';

const FILE = 'hitster-pl-zzzz0001.csv';
const OTHER = 'hitster-pl-zzzz0002.csv';
const listed: Song = { title: 'T', artist: 'X', year: '1980', youtubeId: 'bcdefghijkl' };
const gone: Song = { title: 'Gone', artist: 'Y', year: '1970', youtubeId: 'cdefghijklm' };
const fixed: Song = { ...listed, year: '1981' };
const rows = {
  first: '1,X,T,https://youtu.be/bcdefghijkl,h,V,1980\n',
  mended: '1,X,T,https://youtu.be/bcdefghijkl,h,V,1981\n',
  second: '2,Y,Gone,https://youtu.be/cdefghijklm,h,V,1970\n',
  added: `3,Nobody,Invented,${VIDEO},${HASH},Clip,1990\n`,
};
const cards = { '00001': { ...fixed, original: listed } };
const deck: Deck = { id: 'zzzz0001', name: 'Known', cards };
const other: Deck = { id: 'zzzz0002', name: 'Other', cards };
const changes: DeckChanges = {
  deck: 'zzzz0001',
  name: 'Known',
  isNew: false,
  corrections: [correctionOf(listed, fixed)],
  cards: [
    {
      deck: 'zzzz0001',
      number: '00003',
      deckName: 'Known',
      song: { title: 'Invented', artist: 'Nobody', year: '1990', youtubeId: 'abcdefghijk' },
    },
  ],
  removals: [{ deck: 'zzzz0001', number: '00002', id: correctionId(gone), song: gone }],
};
const all = {
  corrections: changes.corrections,
  cards: changes.cards,
  removals: changes.removals,
};

beforeEach(() => {
  resetGitHub();
  github.collection = {
    'playlists.csv': `File,Game\n${FILE},Known\n${OTHER},Other\n`,
    [FILE]: HEADER + rows.first + rows.second,
    [OTHER]: HEADER + rows.first + rows.second,
  };
  vi.stubGlobal('fetch', vi.fn(answer));
});
afterEach(() => vi.unstubAllGlobals());

it('sends all changes of a deck as one pull request', async () => {
  expect(await sendChanges(changes, [deck, other], 'key')).toEqual({ url: PULL, changes: all });
  expect(github.fork).toEqual({
    ...github.collection,
    [FILE]: HEADER + rows.mended + rows.added,
    // The song is corrected in every deck, but cards belong to one.
    [OTHER]: HEADER + rows.mended + rows.second,
  });
  expect(github.pulls).toMatchObject([
    { title: 'Known: correct 1 song, add 1 card, remove 1 card' },
  ]);
});

it('finds the changes in the open pull request instead of sending them twice', async () => {
  await sendChanges(changes, [deck], 'key');
  const sent = { ...github.fork };
  // For example by a device that could not remember it.
  expect(await sendChanges(changes, [deck], 'key')).toEqual({ url: PULL, changes: all });
  expect(github.fork).toEqual(sent);
  expect(github.pulls).toHaveLength(1);
});

it('goes on with the pull request of the start screen, also one of an older version', async () => {
  const { corrections, removals } = changes;
  await sendAdditions([{ ...changes }], 'key');
  github.pulls[0].from = 'me:tunetrace-additions';
  const rest = { ...changes, cards: [] };
  expect(await sendChanges(rest, [deck], 'key')).toEqual({
    url: PULL,
    changes: { corrections, cards: [], removals },
  });
  expect(github.pulls).toHaveLength(1);
  expect(github.fork![FILE]).toBe(HEADER + rows.mended + rows.added);
});

it('says which changes the collection could not take', async () => {
  github.collection[FILE] = HEADER + rows.first + rows.second.replace('Gone', 'Mended');
  const sent = await sendChanges(changes, [deck], 'key');
  expect(sent.changes).toEqual({ ...all, removals: [] });
  expect(github.fork![FILE]).toContain('Mended');

  github.pulls = [];
  github.fork = null;
  const stale = { ...changes, corrections: [], cards: [] };
  await expect(sendChanges(stale, [deck], 'key')).rejects.toBeInstanceOf(NothingToChangeError);
  expect(github.fork).toBeNull();
});
