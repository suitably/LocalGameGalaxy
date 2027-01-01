// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { press, shows, text } from './testing/gameHarness';
import {
  addPlayer,
  closeLongDeck,
  current,
  dialogButton,
  entries,
  menu,
  next,
  openSetup,
  openWithLongDeck,
  place,
  removePlayer,
  renameInDialog,
  startButton,
  t,
} from './testing/timelineHarness';

beforeEach(openWithLongDeck);
afterEach(closeLongDeck);

/** The switch for a player in the card "decade is enough". */
const mark = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('[aria-pressed]')].find(
    (chip) => chip.textContent === name,
  )!;

it('lets a marked player place a song by its decade, and sorts it in by year', async () => {
  await openSetup();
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

it('keeps the mark when the player is renamed while somebody else leaves the game', async () => {
  await openSetup();
  for (const name of ['Anna', 'Ben', 'Clara']) await addPlayer(name);
  await act(async () => mark('Anna').click());
  await act(async () => mark('Ben').click());
  await removePlayer('Clara');
  await act(async () => startButton().click());
  expect(text()).toContain(t('decade_turn'));
  await menu('common.passAndPlay.players');
  await renameInDialog('Ben', 'Nina');
  await removePlayer('Anna');
  await addPlayer('David');
  await act(async () => dialogButton('common.passAndPlay.playersApply').click());
  expect(text()).toContain(`${t('turn')} Nina`);
  expect(text()).toContain(t('decade_turn'));
  await place(true);
  await next();
  expect(text()).toContain(`${t('turn')} David`);
  expect(text()).not.toContain(t('decade_turn'));
});

it('is enough for a team in which everybody is marked', async () => {
  await openSetup();
  for (const name of ['Anna', 'Ben', 'Clara']) await addPlayer(name);
  expect(text()).not.toContain(t('decade_hint_teams'));
  await press('2');
  expect(text()).toContain(t('decade_hint_teams'));
  // Anna and Clara are team 1, Ben is team 2.
  await act(async () => mark('Anna').click());
  await act(async () => mark('Ben').click());
  await act(async () => startButton().click());
  expect(text()).toContain('Anna, Clara');
  expect(text()).not.toContain(t('decade_turn'));
  await place(true);
  await next();
  expect(text()).toContain(t('decade_turn_team'));
});
