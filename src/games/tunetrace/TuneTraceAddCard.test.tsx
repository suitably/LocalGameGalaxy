// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  closeGame,
  openGame,
  SONGS,
  button,
  camera,
  link,
  press,
  shows,
  text,
  type,
  youtube,
} from './testing/gameHarness';
// After the harness, which brings the IndexedDB it opens.
import { deleteDeck, loadAdditions, loadDecks, saveDecks } from './logic/library';
import { NothingToChangeError } from '../../lib/githubForkPr';

const send = vi.hoisted(() => vi.fn());
vi.mock('./logic/additionPr', () => ({ sendAdditions: send }));

beforeEach(async () => {
  await deleteDeck('cccc0001');
  await deleteDeck('deck1');
  await openGame();
  await press('games.tunetrace.scan.button');
  await press('games.tunetrace.youtube.allow');
});
afterEach(closeGame);

const scan = (code: string) => act(async () => camera.scan(code));
const enterSong = async (title: string, video: string) => {
  await press('games.tunetrace.add.button');
  await type('games.tunetrace.correct.song_title', title);
  await type('games.tunetrace.correct.artist', 'Nobody');
  await type('games.tunetrace.correct.year', '1990');
  await type('games.tunetrace.correct.link', `https://youtu.be/${video}`);
};
const save = 'games.tunetrace.add.save';
const closed = () => vi.waitFor(() => expect(document.querySelector('[role=dialog]')).toBeNull());

it('adds an unknown card of a known deck and plays it covered', async () => {
  await scan('https://www.hitstergame.com/de/deck1/00003');
  await shows('games.tunetrace.add.unknown_song 3 My deck');
  await enterSong('Invented', 'ccccccccccc');
  // The device knows the deck, so there is nothing to name.
  expect(text()).not.toContain('games.tunetrace.add.edition');
  await type('games.tunetrace.correct.year', '0990');
  expect(button(save)).toHaveProperty('disabled', true);
  await type('games.tunetrace.correct.year', '1990');
  await press(save);
  await shows('games.tunetrace.play.question');
  await closed();
  expect(youtube.videos.at(-1)).toBe('ccccccccccc');
  expect(text()).not.toContain('Invented');

  // A mistake is mended in the card itself: no list has it, so there is no correction to report.
  await press('games.tunetrace.play.reveal');
  await press('games.tunetrace.correct.title');
  // It is submitted as a new card, so the same years count as when it was added.
  await type('games.tunetrace.correct.year', '');
  expect(button('games.tunetrace.correct.save')).toHaveProperty('disabled', true);
  await type('games.tunetrace.correct.year', '1991');
  await press('games.tunetrace.correct.save');
  await closed();
  await shows('1991');
  const [deck] = (await loadDecks()).filter(({ id }) => id === 'deck1');
  expect(deck.cards).toMatchObject({ '00001': SONGS[0], '00003': { year: '1991' } });
  expect(deck.cards['00003'].original).toBeUndefined();
  expect(await loadAdditions()).toMatchObject([
    { deck: 'deck1', region: 'de', isNew: false, cards: [{ number: '00003' }] },
  ]);
});

it('adds cards of a deck the collection does not have and asks for its name once', async () => {
  await scan('https://www.hitstergame.com/de/cccc0001/00007');
  await press('games.tunetrace.scan.missing_load');
  await shows('games.tunetrace.add.unknown_deck');
  await enterSong('Invented', 'ccccccccccc');
  expect(button(save)).toHaveProperty('disabled', true);
  await type('games.tunetrace.add.edition', 'New edition');
  await press(save);
  await shows('games.tunetrace.play.question');

  await press('games.tunetrace.play.next_card');
  expect(document.querySelector('[data-testid=song-cover]')).not.toBeNull();
  await scan('https://www.hitstergame.com/de/cccc0001/00008');
  // The collection may have the edition by now.
  await press('games.tunetrace.scan.missing_load');
  await shows('games.tunetrace.add.unknown_song 8 New edition');
  // The last song is silent while the video of the next one is tried.
  expect(document.querySelector('[data-testid=song-cover]')).toBeNull();
  await enterSong('Second', 'ddddddddddd');
  expect(text()).not.toContain('games.tunetrace.add.edition');
  await press(save);
  await vi.waitFor(() => expect(youtube.videos.at(-1)).toBe('ddddddddddd'));

  // After a reload the first card plays without another question.
  await closeGame();
  await openGame();
  await shows('New edition');
  await press('games.tunetrace.scan.button');
  if (button('games.tunetrace.youtube.allow')) await press('games.tunetrace.youtube.allow');
  await scan('https://www.hitstergame.com/de/cccc0001/00007');
  expect(youtube.videos).toEqual(['ccccccccccc']);
});

it('offers to add a card that the deck just loaded does not have', async () => {
  await scan('https://www.hitstergame.com/en/bbbb0001/00009');
  await press('games.tunetrace.scan.missing_load');
  await shows('games.tunetrace.add.unknown_song 9 Party');
});

it('submits the added cards, by issue without a key and as a pull request with one', async () => {
  await scan('https://www.hitstergame.com/de/deck1/00003');
  await enterSong('Invented', 'ccccccccccc');
  await press(save);
  await shows('games.tunetrace.play.question');
  await closeGame();
  await openGame();
  // `openGame` puts the deck back as it was loaded; the added card stays.
  await shows('games.tunetrace.added.unsent 1');
  await press('games.tunetrace.added.submit');
  await shows('games.tunetrace.added.hint');
  const report = new URL(link('games.tunetrace.report.issue').href).searchParams;
  expect(report.get('title')).toBe('Add card 3 to My deck');
  expect(report.get('body')).toContain(
    '3,Invented,Nobody,1990,https://www.youtube.com/watch?v=ccccccccccc',
  );

  await press('github.set_up');
  await type('github.token_label', 'key');
  await act(async () => (document.activeElement as HTMLElement).blur());
  send.mockImplementation(async (additions: Array<{ cards: unknown[] }>) => ({
    url: 'https://github.com/o/r/pull/7',
    cards: additions.flatMap(({ cards }) => cards),
  }));
  await press('games.tunetrace.report.send');
  await shows('games.tunetrace.added.sent');
  expect(send).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({ deck: 'deck1' })], 'key');
  await press('games.tunetrace.correct.done');
  await shows('games.tunetrace.added.all_sent');
  expect(button('games.tunetrace.added.submit')).toBeUndefined();
  expect(link('games.tunetrace.report.view').href).toBe('https://github.com/o/r/pull/7');

  // The pull request may have been closed without being merged; the app does not know.
  await closed();
  await press('games.tunetrace.added.again');
  send.mockRejectedValueOnce(new NothingToChangeError());
  await press('games.tunetrace.report.send');
  await shows('games.tunetrace.added.nothing_again');
  send.mockImplementation(async (additions: Array<{ cards: unknown[] }>) => ({
    url: 'https://github.com/o/r/pull/8',
    cards: additions.flatMap(({ cards }) => cards),
  }));
  await press('games.tunetrace.report.send');
  await shows('games.tunetrace.added.sent');
  expect(send).toHaveBeenLastCalledWith(
    [
      expect.objectContaining({
        deck: 'deck1',
        cards: [expect.objectContaining({ number: '00003' })],
      }),
    ],
    'key',
  );
  await press('games.tunetrace.correct.done');
  await closed();
  await vi.waitFor(() =>
    expect(link('games.tunetrace.report.view').href).toBe('https://github.com/o/r/pull/8'),
  );
});

it('says that added cards are deleted with their deck', async () => {
  await saveDecks([{ id: 'deck1', name: 'My deck', cards: { '00001': SONGS[0] } }]);
  await scan('https://www.hitstergame.com/de/deck1/00003');
  await enterSong('Invented', 'ccccccccccc');
  await press(save);
  await shows('games.tunetrace.play.question');
  await closeGame();
  await openGame();
  const bin = document.querySelector<HTMLElement>('[aria-label$="delete My deck"]')!;
  await act(async () => bin.click());
  expect(text()).toContain('games.tunetrace.playlists.delete_added 1');
  await press('common.delete');
  await vi.waitFor(async () => expect(await loadDecks()).toEqual([]));
});
