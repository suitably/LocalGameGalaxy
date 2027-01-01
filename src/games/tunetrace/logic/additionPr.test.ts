import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NothingToChangeError } from '../../../lib/githubForkPr';
import { sendAdditions } from './additionPr';
import { sendCorrection } from './correctionPr';
import type { AddedCard, DeckAdditions, Song } from './types';

/** A GitHub that only exists here: the collection, the user's fork and its pull request. */
const REPO = '/repos/andygruber/songseeker-hitster-playlists';
const FORK = '/repos/me/songseeker-hitster-playlists';
const PULL = 'https://github.com/o/r/pull/1';
const HEADER = 'Card#,Artist,Title,URL,Hashed Info,Youtube-Title,Year\n';
let collection: Record<string, string>;
let fork: Record<string, string> | null;
let pulls: Array<Record<string, unknown>>;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const base64 = (text: string) => Buffer.from(text).toString('base64');

async function answer(address: string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(address);
  if (url.host === 'raw.githubusercontent.com') return new Response(collection['playlists.csv']);
  if (url.host === 'www.youtube.com') return json({ title: 'Clip', author_name: 'Channel' });
  expect(url.host).toBe('api.github.com');
  const { pathname } = url;
  const method = init.method ?? 'GET';
  const body = JSON.parse(String(init.body ?? '{}')) as Record<string, string>;
  if (pathname === '/user') return json({ login: 'me' });
  if (pathname === REPO) return json({ default_branch: 'main' });
  if (pathname === `${REPO}/forks`) return json({ full_name: FORK.slice('/repos/'.length) });
  if (pathname === `${REPO}/git/ref/heads/main`) return json({ object: { sha: 'S' } });
  if (pathname === `${FORK}/git/refs`) {
    fork = { ...collection };
    return json({}, 201);
  }
  if (pathname.startsWith(`${REPO}/pulls`)) {
    if (method === 'GET') return json(pulls);
    if (method === 'PATCH') Object.assign(pulls[0], body);
    else {
      const head = { repo: { full_name: FORK.slice('/repos/'.length) } };
      pulls.push({ ...body, number: 1, html_url: PULL, head });
    }
    return json(pulls[0]);
  }
  const [, repo, file] = /^(.*)\/contents\/(.*)$/.exec(pathname)!;
  const files = repo === FORK ? fork! : collection;
  if (method === 'PUT') {
    expect(repo).toBe(FORK);
    // GitHub wants the version that is replaced, and none for a new file.
    expect(body.sha).toBe(file in files ? `sha of ${file}` : undefined);
    files[file] = Buffer.from(body.content, 'base64').toString();
    return json({});
  }
  return file in files
    ? json({ sha: `sha of ${file}`, content: base64(files[file]) })
    : json({ message: 'Not Found' }, 404);
}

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
  collection = {
    'playlists.csv': 'File,Game\nhitster-pl-zzzz0001.csv,Known\n',
    'hitster-pl-zzzz0001.csv': `${HEADER}1,X,T,https://youtu.be/bcdefghijkl,h,V,1980\n`,
  };
  fork = null;
  pulls = [];
  vi.stubGlobal('fetch', vi.fn(answer));
});
afterEach(() => vi.unstubAllGlobals());

// printf 'ClipChannel' | sha256sum
const HASH = '38349b0dde0f3036d85ed7870e0d6d1c8703399f13efcb06c6768131d47d930c';
const VIDEO = 'https://www.youtube.com/watch?v=abcdefghijk';

it('sends cards of a known deck and a new edition as one pull request', async () => {
  const sent = await sendAdditions([known, edition('00012')], 'key');
  expect(sent).toEqual({ url: PULL, cards: [...known.cards, ...edition('00012').cards] });
  expect(fork).toEqual({
    'playlists.csv': `${collection['playlists.csv']}hitster-de-zzzz0009.csv,My edition\n`,
    'hitster-pl-zzzz0001.csv': `${collection['hitster-pl-zzzz0001.csv']}2,Nobody,Invented,${VIDEO},${HASH},Clip,1990\n`,
    'hitster-de-zzzz0009.csv': `Card#,Title,Artist,Year,URL,Hashed Info,Youtube-Title\n12,Invented,Nobody,1990,${VIDEO},${HASH},Clip\n`,
  });
  expect(pulls).toMatchObject([{ title: 'Add cards to 2 decks', head: { repo: {} } }]);
  expect(pulls[0].body).toContain('New edition: file `hitster-de-zzzz0009.csv`');
});

it('adds the next cards of the edition to the open pull request', async () => {
  await sendAdditions([edition('00012')], 'key');
  await sendAdditions([edition('00013')], 'key');
  expect(pulls).toHaveLength(1);
  expect(pulls[0].title).toBe('Add several song cards');
  expect(fork!['hitster-de-zzzz0009.csv'].match(/^\d+/gm)).toEqual(['12', '13']);
  expect(fork!['playlists.csv'].match(/zzzz0009/g)).toHaveLength(1);
});

it('opens a new pull request for the same cards only once the first one is closed', async () => {
  await sendAdditions([known, edition('00012')], 'key');
  const sent = { ...fork };
  await expect(sendAdditions([known, edition('00012')], 'key')).rejects.toBeInstanceOf(
    NothingToChangeError,
  );
  expect(pulls).toHaveLength(1);

  // Closed without being merged: GitHub no longer lists it, and the collection is as before.
  pulls = [];
  const { cards } = await sendAdditions([known, edition('00012')], 'key');
  expect(cards).toHaveLength(2);
  expect(pulls).toMatchObject([{ title: 'Add cards to 2 decks' }]);
  expect(fork).toEqual(sent);
});

it('sends nothing the collection has already, or cannot take', async () => {
  const there = { ...known, cards: [card('zzzz0001', '00001')] };
  await expect(sendAdditions([there], 'key')).rejects.toBeInstanceOf(NothingToChangeError);
  const homemade = { ...edition('00001'), region: undefined };
  await expect(sendAdditions([homemade], 'key')).rejects.toBeInstanceOf(NothingToChangeError);
  expect(fork).toBeNull();
});

it('sends a corrected video with its title and hash', async () => {
  const listed: Song = { title: 'T', artist: 'X', year: '1980', youtubeId: 'bcdefghijkl' };
  const song: Song = { ...listed, youtubeId: 'abcdefghijk', original: listed };
  const deck = { id: 'zzzz0001', name: 'Known', cards: { '00001': song } };
  expect(await sendCorrection(song, [deck], 'key')).toBe(PULL);
  expect(fork).toEqual({
    ...collection,
    'hitster-pl-zzzz0001.csv': `${HEADER}1,X,T,${VIDEO},${HASH},Clip,1980\n`,
  });
});
