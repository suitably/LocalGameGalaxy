// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { button, event, eventually, press, text, type } from './testing/gameHarness';
import {
  t,
  closeLongDeck,
  current,
  dialogButton,
  entries,
  gaps,
  next,
  openWithLongDeck,
  openSetup,
  place,
  startButton,
  startGame,
  turnChipsOn,
} from './testing/timelineHarness';

beforeEach(openWithLongDeck);
afterEach(closeLongDeck);

const c = (key: string) => `games.tunetrace.chips.${key}`;
const labelled = (label: string) => document.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
const tap = (label: string) => act(async () => labelled(label).click());
const chipsOf = (player: number) =>
  labelled(`${c('of')} Player ${player}`).querySelector('[role="status"]')!.textContent;
const choose = (label: string) =>
  act(async () =>
    [...document.querySelectorAll<HTMLElement>('[role="dialog"] li [role="button"]')]
      .find((row) => row.textContent?.includes(label))!
      .click(),
  );
const dialogGone = () =>
  eventually(() => expect(document.querySelector('[role="dialog"]')).toBeNull());

it('shows nothing of the chips when they are off', async () => {
  await startGame();
  const chipTexts = () => `${text()}${document.body.innerHTML}`.includes('games.tunetrace.chips');
  expect(chipTexts()).toBe(false);
  await place(false);
  expect(text()).toContain(t('wrong'));
  expect(chipTexts()).toBe(false);
});

it('has no chips in a game together, whatever was chosen against each other', async () => {
  await openSetup();
  await turnChipsOn();
  expect(text()).toContain(c('at_start'));
  await press(t('mode_together'));
  expect(document.querySelector('[role="switch"]')).toBeNull();
  expect(text()).not.toContain(c('at_start'));
  await act(async () => startButton().click());
  // The solution follows the choice at once, without a veto.
  await place(false);
  expect(text()).toContain('games.tunetrace.together.wrong 2');
  expect(document.body.innerHTML).not.toContain('games.tunetrace.chips');
});

it('awards the song to a veto on the right gap, and counts chips by hand', async () => {
  await startGame(true);
  expect([chipsOf(1), chipsOf(2)]).toEqual(['2', '2']);
  await tap(`${c('more')} Player 1`);
  await tap(`${c('less')} Player 1`);
  expect(chipsOf(1)).toBe('2');

  const { title, year } = current();
  const own = Number(entries()[0].querySelector('span')!.textContent);
  await place(false);
  // Nothing is given away yet: the others can object.
  expect(text()).not.toContain(title);
  expect(gaps()).toHaveLength(0);
  for (const round of ['taken back', 'kept']) {
    await press(c('veto'));
    expect(document.querySelector('[role="dialog"]')!.textContent).not.toContain('Player 1');
    await choose('Player 2');
    await dialogGone();
    // The gap of player 1 is taken, so the right one is the only one left.
    expect(gaps()).toHaveLength(1);
    await act(async () => gaps()[0].click());
    await press(c('place'));
    expect(chipsOf(2)).toBe('1');
    expect((button(c('veto')) as HTMLButtonElement).disabled).toBe(true);
    if (round === 'kept') break;
    await tap(`${c('take_back_of')} Player 2`);
    expect(chipsOf(2)).toBe('2');
  }
  await press('games.tunetrace.play.reveal');
  expect(text()).toContain(`${c('veto_won')} Player 2`);
  expect(text()).toContain(title);
  expect(entries()).toHaveLength(1);
  expect((button(c('pile_count')) as HTMLButtonElement).disabled).toBe(true);

  await press(c('give'));
  await choose('Player 1');
  await dialogGone();
  expect(chipsOf(1)).toBe('3');
  await next();
  const years = entries().map((li) => li.querySelector('span')!.textContent);
  expect(years).toHaveLength(2);
  expect(years).toContain(year);
  expect(years).not.toContain(String(own));
});

it('skips a song for a chip taken off by hand, until a gap is chosen', async () => {
  await startGame(true);
  const unwanted = current();
  await press(t('skip'));
  await tap(`${c('less')} Player 1`);
  expect(current()).not.toBe(unwanted);
  expect([chipsOf(1), chipsOf(2)]).toEqual(['1', '2']);
  // Nobody heard the solution, so the song is not on the pile.
  expect((button(c('pile_count')) as HTMLButtonElement).disabled).toBe(true);

  await place(true);
  expect(button(c('veto'))).toBeDefined();
  expect(button(t('skip'))).toBeUndefined();
  await event('onError', 150);
  await press(t('skip'));
  expect(text()).toContain(`${t('turn')} Player 1`);
});

it('gives every team chips of its own, and a veto wins the song for the team', async () => {
  await openSetup();
  for (const name of ['Anna', 'Ben', 'Clara']) {
    await type('lobby.playerName', name);
    await press('common.add');
  }
  await press('2');
  await turnChipsOn();
  await act(async () => startButton().click());
  const counters = () => document.querySelectorAll('[role="group"] [role="status"]');
  expect(counters()).toHaveLength(2);
  const { title } = current();
  await place(false);
  await press(c('veto'));
  await choose(`${t('team')} 2`);
  await dialogGone();
  await act(async () => gaps()[0].click());
  await press(c('place'));
  expect([...counters()].map((count) => count.textContent)).toEqual(['2', '1']);
  await press('games.tunetrace.play.reveal');
  expect(text()).toContain(`${c('veto_won')} ${t('team')} 2`);
  await next();
  expect(text()).toContain(`${t('turn')} ${t('team')} 2Ben`);
  expect(entries()).toHaveLength(2);
  expect(text()).toContain(title);
});

it('lets the player on turn take a discarded song and pay by hand', async () => {
  await startGame(true);
  const { title } = current();
  await place(false);
  await press('games.tunetrace.play.reveal');
  expect(text()).toContain(c('discarded'));
  await next();

  // A gap chosen before no longer fits the longer timeline.
  await act(async () => gaps()[0].click());
  await press(`${c('pile_count')} 1`);
  await choose(title);
  await act(async () =>
    document
      .querySelector<HTMLElement>(`[role="dialog"] [aria-label="${c('less')} Player 2"]`)!
      .click(),
  );
  await act(async () => dialogButton(c('take_song')).click());
  await dialogGone();
  expect(entries()).toHaveLength(2);
  expect(text()).toContain(title);
  expect(chipsOf(2)).toBe('1');
  expect((button(t('place')) as HTMLButtonElement).disabled).toBe(true);
  expect((button(c('pile_count')) as HTMLButtonElement).disabled).toBe(true);
});

it('tells a player for whom the decade is enough so when they call a veto', async () => {
  await openSetup();
  const marks = [...document.querySelectorAll<HTMLElement>('[aria-pressed]')];
  await act(async () => marks.find((chip) => chip.textContent === 'Player 2')!.click());
  await turnChipsOn();
  await act(async () => startButton().click());
  await place(false);
  // Player 1 is on turn and has no easier rule.
  expect(text()).not.toContain(t('decade_turn'));
  await press(c('veto'));
  await choose('Player 2');
  await dialogGone();
  expect(text()).toContain(`${c('veto_place_hint')} Player 2 ${t('decade_turn')}`);
  await press('common.cancel');
  expect(text()).not.toContain(t('decade_turn'));
});
