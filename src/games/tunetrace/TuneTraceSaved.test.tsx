// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { button, eventually, header, press, reload, shows, text } from './testing/gameHarness';
import { deleteDeck } from './logic/library';
import {
  addPlayer,
  closeLongDeck,
  current,
  dialogButton,
  entries,
  next,
  openSetup,
  openWithLongDeck,
  place,
  startButton,
  startGame,
  t,
  turnChipsOn,
} from './testing/timelineHarness';

beforeEach(openWithLongDeck);
afterEach(closeLongDeck);

const goOn = () => press('common.savedRound.continue');
const isStored = () => storage.get(STORAGE_KEYS.TUNETRACE_TIMELINE_GAME) !== '';
const timeline = () => entries().map((li) => li.textContent);
const pressed = (label: string) => button(label)!.getAttribute('aria-pressed');
/** Opens the setup when YouTube was allowed before. */
const openAgain = () =>
  act(async () =>
    document.querySelector<HTMLElement>(`[aria-label="${t('play_deck')} Long deck"]`)!.click(),
  );

it('goes on after a reload with the same timelines and the same player', async () => {
  await startGame();
  await place(true);
  await next();
  await place(false);
  await next();
  const before = timeline();
  const interrupted = current();
  expect(before).toHaveLength(2);

  await reload();
  await shows(t('saved'));
  expect(text()).toContain('Player 1: 2/5');
  expect(text()).toContain('Player 2: 1/5');
  expect(text()).toContain(`${t('saved_next')} Player 1`);
  await goOn();
  expect(text()).toContain(`${t('turn')} Player 1`);
  expect(timeline()).toEqual(before);
  // The song of the interrupted turn may be known by now.
  expect(current()).not.toBe(interrupted);

  await place(true);
  await next();
  expect(text()).toContain(`${t('turn')} Player 2`);
  expect(text()).toContain('Player 1: 3/5');
});

it('counts a turn whose solution was already shown', async () => {
  await startGame();
  await place(true);
  await reload();
  await shows('Player 1: 2/5');
  await goOn();
  expect(text()).toContain(`${t('turn')} Player 2`);
  expect(text()).toContain('Player 1: 2/5');
});

it('brings back teams, chips and players, also when another game changed the players', async () => {
  await openSetup();
  for (const name of ['Anna', 'Ben', 'Clara']) await addPlayer(name);
  await press('2');
  await turnChipsOn();
  await act(async () => startButton().click());
  storage.setJson(STORAGE_KEYS.LOCAL_ROSTER, [{ name: 'Zoe' }]);

  await reload();
  await shows(t('saved'));
  await goOn();
  expect(text()).toContain(`${t('turn')} ${t('team')} 1`);
  expect(text()).toContain('Anna, Clara');
  const back = header.setHomeAction.mock.lastCall?.[0] as () => void;
  await act(async () => back());
  await act(async () => dialogButton(t('leave')).click());
  for (const name of ['Anna', 'Ben', 'Clara']) expect(button(name)).toBeDefined();
  expect(text()).not.toContain('Zoe');
});

it('shows songs, lives and players of a game together', async () => {
  await openSetup();
  await press(t('mode_together'));
  await act(async () => startButton().click());
  await place(false);
  await reload();
  await shows('Player 1, Player 2');
  const lives = document.querySelector('[role="img"][aria-label*="together.lives"]')!;
  expect(lives.getAttribute('aria-label')).toBe('games.tunetrace.together.lives 2 3');
  await goOn();
  expect(text()).toContain(`${t('turn')} Player 2`);
});

it('asks before a new game gives the saved one up, and opens the setup for it', async () => {
  await startGame();
  await reload();
  await shows(t('saved'));
  await press(t('restart'));
  expect(text()).toContain(t('lost'));
  await act(async () => dialogButton('common.cancel').click());
  expect(isStored()).toBe(true);
  await press(t('restart'));
  await act(async () => dialogButton(t('restart')).click());
  expect(isStored()).toBe(false);
  expect(text()).toContain(`${t('deck')} Long deck 12`);
  expect(startButton().disabled).toBe(false);
});

it('offers nothing after the game was ended or finished', async () => {
  await startGame();
  const back = header.setHomeAction.mock.lastCall?.[0] as () => void;
  await act(async () => back());
  await act(async () => dialogButton(t('leave')).click());
  expect(isStored()).toBe(false);

  await act(async () => startButton().click());
  for (let turn = 0; turn < 8; turn++) {
    expect(isStored()).toBe(true);
    await place(turn % 2 === 0);
    await next();
  }
  expect(text()).toContain(`${t('won')} 1 Player 1`);
  expect(isStored()).toBe(false);
  await reload();
  await shows('Long deck');
  expect(text()).not.toContain(t('saved'));
});

it('keeps the saved game while only the setup is open', async () => {
  await startGame();
  await reload();
  await shows(t('saved'));
  await openAgain();
  const exit = header.setHomeAction.mock.lastCall?.[0] as () => void;
  await act(async () => exit());
  expect(text()).toContain(t('saved'));
});

it('drops a game whose playlist was deleted, and one it cannot read, without a word', async () => {
  await startGame();
  await act(async () => deleteDeck('long'));
  await reload();
  await eventually(() => expect(isStored()).toBe(false));
  expect(text()).not.toContain(t('saved'));

  storage.set(STORAGE_KEYS.TUNETRACE_TIMELINE_GAME, '{"turn":{"phase":"placing"}}');
  await reload();
  expect(text()).not.toContain(t('saved'));
  expect(text()).toContain('My deck');
});

it('opens the setup with the options of the last game', async () => {
  await openSetup();
  await turnChipsOn();
  await reload();
  await shows('Long deck');
  await openAgain();
  expect(pressed('5')).toBe('true');
  expect(document.querySelector<HTMLInputElement>('[role="switch"]')!.checked).toBe(true);
});
