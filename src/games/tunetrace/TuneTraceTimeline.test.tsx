// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { button, event, header, press, shows, text, type } from './testing/gameHarness';
import {
  closeLongDeck,
  current,
  dialogButton,
  entries,
  gaps,
  menu,
  next,
  openSetup,
  openWithLongDeck,
  place,
  startButton,
  startGame,
  t,
} from './testing/timelineHarness';

beforeEach(openWithLongDeck);
afterEach(closeLongDeck);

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

const skipButton = () => button(t('skip')) as HTMLButtonElement | undefined;

it('skips a song nobody wants to guess, for the same player', async () => {
  await startGame();
  const unwanted = current();
  await act(async () => gaps()[0].click());
  await press(t('skip'));
  expect(current()).not.toBe(unwanted);
  expect(text()).toContain(`${t('turn')} Player 1`);
  expect(text()).not.toContain(unwanted.title);
  expect(entries()).toHaveLength(1);
  // The gap was chosen for the other song.
  expect((button(t('place')) as HTMLButtonElement).disabled).toBe(true);
  await place(true);
  expect(skipButton()).toBeUndefined();
});

it('skips only as long as the round has a song for everybody', async () => {
  await startGame();
  // Twelve songs: two first ones, this one, and the last one is for player 2.
  for (let skipped = 0; skipped < 8; skipped++) {
    expect(text()).not.toContain(t('skip_none'));
    await press(t('skip'));
  }
  expect(skipButton()!.disabled).toBe(true);
  expect(text()).toContain(t('skip_none'));
  // A song that does not play can always go.
  await event('onError', 150);
  expect(skipButton()!.disabled).toBe(false);
  expect(text()).not.toContain(t('skip_none'));
  await press(t('skip'));
  expect(text()).toContain(`${t('turn')} Player 1`);
});

it('offers another song for the same player when the video does not play', async () => {
  await startGame();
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
