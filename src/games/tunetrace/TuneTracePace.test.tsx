// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  button,
  closeGame,
  event,
  openGame,
  press,
  shows,
  text,
  youtube,
} from './testing/gameHarness';
import { deleteDeck, saveDecks } from './logic/library';

const t = (key: string) => `games.tunetrace.${key}`;
const PLAYING = 1;
const PAUSED = 2;
const cards = Object.fromEntries(
  Array.from({ length: 12 }, (_, i) => [
    String(i + 1).padStart(5, '0'),
    { title: `Hit ${i}`, artist: 'Band', year: String(1980 + i), youtubeId: `pace-video-${i}` },
  ]),
);

beforeEach(async () => {
  await openGame();
  await act(async () => saveDecks([{ id: 'pace', name: 'Pace deck', cards }]));
  await shows('Pace deck');
});
afterEach(async () => {
  vi.useRealTimers();
  await closeGame();
  await deleteDeck('pace');
});

/** Starts a game with two players; `choices` are tapped in the setup, the switch is for chips. Time stands still then. */
const CHIPS = 'chips';
async function startGame(...choices: string[]) {
  const label = `${t('timeline.play_deck')} Pace deck`;
  await act(async () => document.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.click());
  await press(t('youtube.allow'));
  for (const choice of ['5', ...choices]) {
    if (choice !== CHIPS) await press(choice);
    else await act(async () => document.querySelector<HTMLElement>('[role="switch"]')!.click());
  }
  vi.useFakeTimers({
    toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'],
  });
  await press('common.start');
}
const pass = (seconds: number) => act(async () => vi.advanceTimersByTimeAsync(seconds * 1000));
const clock = () => document.querySelector('[role="timer"]')?.textContent;
const nextButton = () => button(t('timeline.next_for')) as HTMLButtonElement;
const firstGap = () => document.querySelector<HTMLElement>('ol button')!;

it('plays the whole song without a clock unless the setup says otherwise', async () => {
  await startGame();
  youtube.player.getCurrentTime.mockReturnValue(200);
  await event('onReady');
  await event('onStateChange', PLAYING);
  await pass(200);
  expect(youtube.player.pauseVideo).not.toHaveBeenCalled();
  expect(clock()).toBeUndefined();
  expect(text()).not.toContain(t('pace.clip_note'));
  expect(text()).toContain(`${t('timeline.turn')} Player 1`);
});

it('stops a song after the chosen seconds until the solution is shown', async () => {
  await startGame('0:15');
  expect(text()).toContain(`${t('pace.clip_note')} 15`);
  await event('onReady');
  await event('onStateChange', PLAYING);
  youtube.player.getCurrentTime.mockReturnValue(14.9);
  await pass(1);
  expect(youtube.player.pauseVideo).not.toHaveBeenCalled();
  youtube.player.getCurrentTime.mockReturnValue(15);
  await pass(0.2);
  expect(youtube.player.pauseVideo).toHaveBeenCalledTimes(1);
  expect(youtube.player.seekTo).toHaveBeenCalledWith(0, true);

  await event('onStateChange', PAUSED);
  await press(t('play.play'));
  expect(youtube.player.playVideo).toHaveBeenCalledTimes(1);
  await event('onStateChange', PLAYING);
  await act(async () => firstGap().click());
  await press(t('timeline.place'));
  youtube.player.getCurrentTime.mockReturnValue(60);
  await pass(1);
  expect(youtube.player.pauseVideo).toHaveBeenCalledTimes(1);
  expect(text()).not.toContain(t('pace.clip_note'));
});

const jump = (label: string) =>
  act(async () =>
    document.querySelector<HTMLElement>(`[aria-label="${t(`play.${label}`)} 10"]`)!.click(),
  );

it('jumps back and forward, and quick taps add up', async () => {
  await startGame();
  await event('onReady');
  await event('onStateChange', PLAYING);
  youtube.player.getCurrentTime.mockReturnValue(30);
  await jump('forward');
  await jump('forward');
  expect(youtube.player.seekTo.mock.calls).toEqual([
    [40, true],
    [50, true],
  ]);
  await pass(5);
  youtube.player.getCurrentTime.mockReturnValue(55);
  await jump('back');
  expect(youtube.player.seekTo).toHaveBeenLastCalledWith(45, true);
});

it('jumps only within the seconds that may play, until the solution is shown', async () => {
  await startGame('0:15');
  await event('onReady');
  await event('onStateChange', PLAYING);
  youtube.player.getCurrentTime.mockReturnValue(8);
  await jump('forward');
  expect(youtube.player.seekTo).toHaveBeenLastCalledWith(13, true);
  // The clip ends and goes back to the start, where the next jump begins.
  youtube.player.getCurrentTime.mockReturnValue(15);
  await pass(0.2);
  await jump('forward');
  expect(youtube.player.seekTo).toHaveBeenLastCalledWith(10, true);

  await act(async () => firstGap().click());
  await press(t('timeline.place'));
  await pass(2);
  await jump('forward');
  expect(youtube.player.seekTo).toHaveBeenLastCalledWith(25, true);
});

it('discards the song when the time of the turn is up', async () => {
  await startGame('1:00');
  await pass(90);
  expect(clock()).toBe('1:00');
  await event('onReady');
  await event('onStateChange', PLAYING);
  await pass(20);
  expect(clock()).toBe('0:40');
  // Paused or not, and with a gap chosen but not confirmed.
  await event('onStateChange', PAUSED);
  await act(async () => firstGap().click());
  await pass(39);
  expect(clock()).toBe('0:01');
  await pass(1);
  expect(text()).toContain(t('timeline.late'));
  expect(clock()).toBeUndefined();

  // A tap meant for "Place song" does not skip the solution.
  expect(nextButton().disabled).toBe(true);
  await pass(1);
  expect(nextButton().disabled).toBe(false);
  await act(async () => nextButton().click());
  expect(text()).toContain(`${t('timeline.turn')} Player 2`);
  expect(document.querySelectorAll('ol button')).toHaveLength(2);
  expect(clock()).toBe('1:00');
});

it('starts the clock anew for a song that does not play, and takes a life together', async () => {
  await startGame(t('timeline.mode_together'), '1:00');
  await event('onReady');
  await event('onStateChange', PLAYING);
  await pass(50);
  expect(clock()).toBe('0:10');
  await event('onError', 150);
  await pass(90);
  expect(clock()).toBe('1:00');
  await press(t('timeline.skip'));
  expect(text()).toContain(`${t('timeline.turn')} Player 1`);

  await event('onReady');
  await event('onStateChange', PLAYING);
  await pass(60);
  expect(text()).toContain(`${t('together.late')} 2`);
});

it('lets the clock go on while a song YouTube stopped is opened again', async () => {
  await startGame('1:00');
  await event('onReady');
  await event('onStateChange', PLAYING);
  await pass(45);
  await event('onError', 5);
  expect(youtube.videos).toHaveLength(2);
  await pass(5);
  await event('onReady');
  await event('onStateChange', PLAYING);
  expect(clock()).toBe('0:10');
});

it('gives the song after a skipped one the whole time', async () => {
  await startGame('1:00');
  await event('onReady');
  await event('onStateChange', PLAYING);
  await pass(50);
  await press(t('timeline.skip'));
  expect(clock()).toBe('1:00');
  await event('onReady');
  await event('onStateChange', PLAYING);
  await pass(20);
  expect(clock()).toBe('0:40');
  expect(text()).toContain(`${t('timeline.turn')} Player 1`);
});

it('with chips limits only the choice, and a song out of time is discarded without a veto', async () => {
  await startGame(CHIPS, '1:00');
  await event('onReady');
  await event('onStateChange', PLAYING);
  await pass(20);
  expect(clock()).toBe('0:40');
  await act(async () => firstGap().click());
  await press(t('timeline.place'));
  // The others have all the time they need to object.
  expect(clock()).toBeUndefined();
  await pass(60);
  expect(text()).toContain(t('chips.veto_hint'));
  await press(t('chips.veto'));
  await act(async () =>
    document.querySelector<HTMLElement>('[role="dialog"] li [role="button"]')!.click(),
  );
  expect(text()).toContain(t('chips.gap_hint'));
  expect(clock()).toBeUndefined();
  await press('common.cancel');
  await press(t('play.reveal'));
  await act(async () => nextButton().click());

  await event('onReady');
  await event('onStateChange', PLAYING);
  await pass(60);
  expect(text()).toContain(t('chips.late'));
  expect(text()).not.toContain(t('chips.veto_hint'));
});
