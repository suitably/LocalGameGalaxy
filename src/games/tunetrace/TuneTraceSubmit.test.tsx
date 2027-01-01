// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  closeGame,
  openGame,
  SONGS,
  button,
  link,
  press,
  shows,
  text,
  type,
} from './testing/gameHarness';
import { answer, github, HASH, HEADER, PULL, resetGitHub, VIDEO } from './testing/fakeGitHub';
// After the harness, which brings the IndexedDB it opens.
import { deleteDeck, removeCard, saveCard, saveCorrection } from './logic/library';

const FILE = 'hitster-en-deck1.csv';
const rowOf = (number: number, { artist, title, youtubeId, year }: (typeof SONGS)[number]) =>
  `${number},${artist},${title},https://youtu.be/${youtubeId},h,V,${year}\n`;

const tap = (label: string) =>
  act(async () => document.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.click());
const eventually = (check: () => void) =>
  vi.waitFor(async () => {
    await act(async () => {});
    check();
  });
const closed = () => eventually(() => expect(document.querySelector('[role=dialog]')).toBeNull());
const row = (title: string) =>
  [...document.querySelectorAll('li')].find((li) => li.textContent?.includes(title))!;
const card = (number: string, title: string) => ({
  deck: 'deck1',
  number,
  deckName: 'My deck',
  song: { title, artist: 'Nobody', year: '1990', youtubeId: 'abcdefghijk' },
});

beforeEach(async () => {
  await deleteDeck('deck1');
  await openGame();
  resetGitHub();
  github.collection = {
    'playlists.csv': `File,Game\n${FILE},My deck\n`,
    [FILE]: HEADER + rowOf(1, SONGS[0]) + rowOf(2, SONGS[1]),
  };
  vi.stubGlobal('fetch', vi.fn(answer));
  await tap('games.tunetrace.edit.open My deck');
  await press('games.tunetrace.edit.spoiler_open');
  await closed();
});
afterEach(closeGame);

it('submits all changes of the deck together and does not offer them again', async () => {
  expect(button('games.tunetrace.added.submit')).toBeUndefined();
  await act(async () => {
    await saveCorrection(SONGS[0], { ...SONGS[0], year: '1985' });
    await removeCard({ deck: 'deck1', number: '00002' }, SONGS[1]);
    await saveCard(card('00003', 'Invented'));
  });
  await shows('games.tunetrace.submit.unsent 3');
  await press('games.tunetrace.added.submit');
  expect(text()).toContain('games.tunetrace.correct.year: 1984 → 1985');
  expect(text()).toContain('2 · Other tune – Someone');
  expect(text()).toContain('3 · Invented – Nobody');

  // Without a key: the same in a filled-in issue.
  const issue = new URL(link('games.tunetrace.report.issue').href).searchParams;
  expect(issue.get('title')).toBe('My deck: correct 1 song, add 1 card, remove 1 card');
  expect(issue.get('body')).toContain('| `deck1` 1 | Year | 1984 | 1985 |');
  expect(github.pulls).toEqual([]);

  await press('github.set_up');
  await type('github.token_label', 'key');
  await act(async () => (document.activeElement as HTMLElement).blur());
  await press('games.tunetrace.report.send');
  await shows('games.tunetrace.submit.sent');
  expect(github.pulls).toHaveLength(1);
  expect(github.fork![FILE]).toBe(
    `${HEADER}${rowOf(1, { ...SONGS[0], year: '1985' })}3,Nobody,Invented,${VIDEO},${HASH},Clip,1990\n`,
  );
  await press('games.tunetrace.correct.done');
  await closed();
  await shows('games.tunetrace.submit.all_sent');
  expect(link('games.tunetrace.report.view').href).toBe(PULL);
  for (const title of ['Card song', 'Other tune', 'Invented'])
    expect(row(title).textContent).toContain('games.tunetrace.edit.mark.sent');

  // A further change goes alone.
  await act(() => saveCard(card('00004', 'Later')));
  await shows('games.tunetrace.submit.unsent 1');
  expect(row('Later').textContent).not.toContain('games.tunetrace.edit.mark.sent');
  await press('games.tunetrace.added.submit');
  expect(text()).not.toContain('3 · Invented');
  await press('games.tunetrace.report.send');
  await shows('games.tunetrace.submit.sent');
  expect(github.pulls).toHaveLength(1);
  expect(github.fork![FILE].match(/^\d+/gm)).toEqual(['1', '3', '4']);
});

it('keeps offering a change the collection cannot take', async () => {
  github.collection[FILE] = HEADER + rowOf(1, SONGS[0]);
  localStorage.clear();
  await act(async () => {
    await removeCard({ deck: 'deck1', number: '00002' }, SONGS[1]);
  });
  await shows('games.tunetrace.submit.unsent 1');
  await press('games.tunetrace.added.submit');
  await press('github.set_up');
  await type('github.token_label', 'key');
  await act(async () => (document.activeElement as HTMLElement).blur());
  await press('games.tunetrace.report.send');
  await shows('games.tunetrace.submit.nothing');
  expect(github.pulls).toEqual([]);
  await press('games.tunetrace.correct.done');
  await closed();
  expect(text()).toContain('games.tunetrace.submit.unsent 1');
});
