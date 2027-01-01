// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { MenuItem } from '../../context/headerMenuItems';
import {
  button,
  closeGame,
  event,
  header,
  openGame,
  press,
  shows,
  text,
  type,
  youtube,
} from './testing/gameHarness';
import { deleteDeck, saveCorrection, saveDecks } from './logic/library';
import type { Song } from './logic/types';

const t = (key: string) => `games.tunetrace.timeline.${key}`;
const SONGS: Song[] = Array.from({ length: 12 }, (_, i) => ({
  title: `Hit ${'ABCDEFGHIJKL'[i]}`,
  artist: 'Band',
  year: String(1980 + i),
  youtubeId: `video-${String(i).padStart(5, '0')}`,
}));

beforeEach(async () => {
  await openGame();
  await act(async () =>
    saveDecks([
      {
        id: 'long',
        name: 'Long deck',
        cards: Object.fromEntries(SONGS.map((s, i) => [String(i + 1).padStart(5, '0'), s])),
      },
    ]),
  );
  await shows('Long deck');
});
afterEach(async () => {
  await closeGame();
  await deleteDeck('long');
  // A year corrected in one test would make `current()` wrong in the next.
  for (const song of SONGS) await saveCorrection(song, null);
});

const dialogButton = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"] button')].find(
    (b) => b.textContent === label,
  )!;
const entries = () =>
  [...document.querySelectorAll('ol > li')].filter((li) => !li.querySelector('button'));
const gaps = () => [...document.querySelectorAll<HTMLElement>('ol button')];
const current = () => SONGS.find(({ youtubeId }) => youtubeId === youtube.videos.at(-1))!;
const startButton = () => button('common.start') as HTMLButtonElement;
const menu = (label: string) =>
  act(async () => {
    const items = header.setMenuItems.mock.lastCall?.[0] as MenuItem[];
    items.find((item) => item.label === label)!.action();
  });

async function openSetup() {
  const entry = document.querySelector<HTMLElement>(`[aria-label="${t('play_deck')} Long deck"]`)!;
  await act(async () => entry.click());
  await press('games.tunetrace.youtube.allow');
}

/** Starts with the two default players and five songs to win. */
async function startGame() {
  await openSetup();
  await press('5');
  await act(async () => startButton().click());
}
/** The switch for a player in the card "decade is enough". */
const mark = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('[aria-pressed]')].find(
    (chip) => chip.textContent === name,
  )!;

/** Taps the right gap, or a wrong one, and confirms it. */
async function place(right: boolean) {
  const years = entries().map((li) => Number(li.querySelector('span')!.textContent));
  const at = years.filter((year) => year < Number(current().year)).length;
  await act(async () => gaps()[right ? at : (at + 1) % (years.length + 1)].click());
  await press(t('place'));
}
const next = () => act(async () => (button(t('next_for')) ?? button(t('show_result')))!.click());

it('starts only with enough songs for players and target', async () => {
  await startGame();
  const back = header.setHomeAction.mock.lastCall?.[0] as () => void;
  await act(async () => back());
  await act(async () => dialogButton(t('leave')).click());
  expect(startButton().disabled).toBe(false);
  await press('10');
  expect(startButton().disabled).toBe(true);
  expect(text()).toContain(`${t('too_few')} 12 20 10`);
});

it('takes turns until one player has five songs, then shows the winner', async () => {
  await startGame();
  const played: string[] = [];
  for (let turn = 0; turn < 8; turn++) {
    const { title, youtubeId } = current();
    expect(played).not.toContain(youtubeId);
    played.push(youtubeId);
    expect(text()).toContain(`${t('turn')} Player ${(turn % 2) + 1}`);
    expect(text()).not.toContain(title);
    expect((button(t('place')) as HTMLButtonElement).disabled).toBe(true);
    const before = entries().length;
    // Player 1 is always right, player 2 never.
    const right = turn % 2 === 0;
    await place(right);
    expect(text()).toContain(t(right ? 'right' : 'wrong'));
    expect(text()).toContain(title);
    expect(entries()).toHaveLength(before + (right ? 1 : 0));
    await next();
  }
  expect(text()).toContain(`${t('won')} 1 Player 1`);
  expect(text()).toContain('1. Player 1');
  expect(text()).toContain('2. Player 2');
  await press(t('again'));
  expect(text()).toContain(`${t('turn')} Player 1`);
  expect(entries()).toHaveLength(1);
});

it('offers another song for the same player when the video does not play', async () => {
  await startGame();
  expect(button(t('skip'))).toBeUndefined();
  const blocked = current();
  await event('onError', 150);
  await press(t('skip'));
  expect(current()).not.toBe(blocked);
  expect(text()).toContain(`${t('turn')} Player 1`);
  expect(text()).not.toContain(blocked.title);
});

it('goes by the corrected year, and not at all when the solution was shown first', async () => {
  await startGame();
  await place(false);
  expect(text()).toContain(t('wrong'));
  await press('games.tunetrace.correct.title');
  // The year of the only song on the timeline is right on both sides.
  const own = entries()[0].querySelector('span')!.textContent!;
  await type('games.tunetrace.correct.year', own);
  await press('games.tunetrace.correct.save');
  await shows(t('right'));
  await act(async () => dialogButton('games.tunetrace.correct.done').click());
  expect(entries()).toHaveLength(2);
  await next();

  expect(text()).toContain(`${t('turn')} Player 2`);
  await event('onError', 150);
  await press('games.tunetrace.play.correct');
  expect(text()).toContain(t('void'));
  const close = document.querySelector<HTMLElement>('[role="dialog"] [aria-label="common.close"]')!;
  await act(async () => close.click());
  await next();
  expect(text()).toContain(`${t('turn')} Player 2`);
});

it('asks before a running game is lost, and keeps it when players are only renamed', async () => {
  await startGame();
  await place(true);
  await menu('common.passAndPlay.players');
  await act(async () => dialogButton('common.save').click());
  expect(text()).toContain(t('right'));

  await menu(t('restart'));
  expect(text()).toContain(t('lost'));
  await act(async () => dialogButton('common.cancel').click());
  expect(text()).toContain(t('right'));
  await menu(t('restart'));
  await act(async () => dialogButton(t('restart')).click());
  expect(text()).not.toContain(t('right'));
  expect(entries()).toHaveLength(1);
});

it('forgets the chosen gap when the game starts over in the first turn', async () => {
  await startGame();
  await act(async () => gaps()[0].click());
  expect((button(t('place')) as HTMLButtonElement).disabled).toBe(false);
  await menu(t('restart'));
  await act(async () => dialogButton(t('restart')).click());
  expect((button(t('place')) as HTMLButtonElement).disabled).toBe(true);
});

it('lets a marked player place a song by its decade, and sorts it in by year', async () => {
  await openSetup();
  await press('5');
  expect(mark('Player 1').getAttribute('aria-pressed')).toBe('false');
  await act(async () => mark('Player 1').click());
  expect(mark('Player 1').getAttribute('aria-pressed')).toBe('true');
  expect(mark('Player 2').getAttribute('aria-pressed')).toBe('false');
  await act(async () => startButton().click());

  // The deck has 1980 to 1991: draw until song and timeline are from the same decade.
  const own = () => entries()[0].querySelector('span')!.textContent!;
  while (own().slice(0, 3) !== current().year!.slice(0, 3)) {
    await menu(t('restart'));
    await act(async () => dialogButton(t('restart')).click());
  }
  expect(text()).toContain(t('decade_turn'));
  const years = [own(), current().year!].sort();
  await place(false);
  expect(text()).toContain(t('right_decade'));
  expect(entries().map((li) => li.querySelector('span')!.textContent)).toEqual(years);
  await next();

  expect(text()).toContain(`${t('turn')} Player 2`);
  expect(text()).not.toContain(t('decade_turn'));
  await place(false);
  expect(text()).toContain(t('wrong'));
});

it('keeps the mark when the player gets another name', async () => {
  await openSetup();
  await act(async () => mark('Player 2').click());
  const chip = document.querySelector<HTMLElement>('[title="lobby.renamePlayer Player 2"]')!;
  await act(async () => chip.click());
  // The form for a new player has a field of the same name, so the one in the dialog is meant.
  const input = document.querySelector<HTMLInputElement>('[role="dialog"] input')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Mia');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => dialogButton('common.save').click());
  await shows('Mia');
  expect(mark('Mia').getAttribute('aria-pressed')).toBe('true');
  expect(mark('Player 1').getAttribute('aria-pressed')).toBe('false');
});

it('shares one timeline and three lives together, and keeps the best result', async () => {
  const c = (key: string) => `games.tunetrace.together.${key}`;
  const lives = () => document.querySelector(`[role="img"][aria-label^="${c('lives')}"]`);
  const playTogether = async (rights: readonly boolean[]) => {
    for (const [turn, right] of rights.entries()) {
      expect(text()).toContain(`${t('turn')} Player ${(turn % 2) + 1}`);
      const before = entries().length;
      await place(right);
      expect(entries()).toHaveLength(before + (right ? 1 : 0));
      await next();
    }
  };
  await openSetup();
  await press(t('mode_together'));
  expect(text()).not.toContain(t('target'));
  expect(text()).not.toContain(c('best'));
  await act(async () => startButton().click());

  expect(entries()).toHaveLength(1);
  expect(lives()!.getAttribute('aria-label')).toBe(`${c('lives')} 3 3`);
  await place(false);
  expect(text()).toContain(`${c('wrong')} 2`);
  expect(lives()!.getAttribute('aria-label')).toBe(`${c('lives')} 2 3`);
  await next();
  await place(true);
  expect(entries()).toHaveLength(2);
  await next();
  await place(false);
  await next();
  await place(false);
  expect(text()).toContain(c('wrong_last'));
  await press(t('show_result'));
  expect(text()).toContain(`${c('done')} 2`);
  expect(text()).toContain(`${c('best')} 2`);
  expect(text()).toContain(c('no_lives'));

  // Better the second time, then worse.
  await press(t('again'));
  await playTogether([true, true, false, false, false]);
  expect(text()).toContain(`${c('done')} 3`);
  expect(text()).toContain(`${c('new_best')} 2`);
  await press(t('again'));
  await playTogether([false, false, false]);
  expect(text()).toContain(`${c('done')} 1`);
  expect(text()).toContain(`${c('best')} 3`);
  await press(t('change'));
  expect(text()).toContain(`${c('best')} 3`);
});
