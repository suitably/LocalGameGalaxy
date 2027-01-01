// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { press, text, type } from './testing/gameHarness';
import {
  closeLongDeck,
  dialogButton,
  menu,
  next,
  openSetup,
  openWithLongDeck,
  place,
  startButton,
  t,
} from './testing/timelineHarness';

beforeEach(openWithLongDeck);
afterEach(closeLongDeck);

const labelled = (label: string, within: ParentNode = document) =>
  within.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
/** Puts a player into a team in the setup. */
const moveTo = (player: string, team: number) =>
  act(async () => labelled(`${t('team')} ${team}`, labelled(`${t('team_of')} ${player}`)).click());
const teamOf = (player: string) =>
  labelled(`${t('team_of')} ${player}`).querySelector('[aria-pressed="true"]')!.textContent;

/** The setup with Anna and Clara in team 1 and Ben in team 2. */
async function setUpTeams() {
  await openSetup();
  for (const name of ['Anna', 'Ben', 'Clara']) {
    await type('lobby.playerName', name);
    await press('common.add');
  }
  await press('2');
}

it('plays in teams: one timeline each, and the winner screen ranks the teams', async () => {
  await setUpTeams();
  expect(['Anna', 'Ben', 'Clara'].map(teamOf)).toEqual(['1', '2', '1']);
  await moveTo('Ben', 1);
  expect(text()).toContain(t('empty_team'));
  expect(startButton().disabled).toBe(true);
  await moveTo('Ben', 2);
  expect(['Anna', 'Ben', 'Clara'].map(teamOf)).toEqual(['1', '2', '1']);

  // Twelve songs are enough for two teams, though not for three players.
  await act(async () => startButton().click());
  for (let turn = 0; turn < 8; turn++) {
    expect(text()).toContain(`${t('turn')} ${t('team')} ${(turn % 2) + 1}`);
    expect(text()).toContain(turn % 2 === 0 ? 'Anna, Clara' : 'Ben');
    expect(text()).toContain(t('place_hint_team'));
    await place(turn % 2 === 1);
    await next();
  }
  expect(text()).toContain(`${t('won')} 1 ${t('team')} 2`);
  expect(text()).toContain(`1. ${t('team')} 2Ben`);
  expect(text()).toContain(`2. ${t('team')} 1Anna, Clara`);
});

it('has no teams in a game together, but keeps them for the next game against each other', async () => {
  await setUpTeams();
  await moveTo('Clara', 2);
  await press(t('mode_together'));
  expect(text()).not.toContain(t('teams_hint'));
  await act(async () => startButton().click());
  for (const name of ['Anna', 'Ben', 'Clara']) {
    expect(text()).toContain(`${t('turn')} ${name}`);
    expect(text()).not.toContain(t('place_hint_team'));
    await place(false);
    await next();
  }
  await press(t('change'));
  await press(t('mode_versus'));
  expect(['Anna', 'Ben', 'Clara'].map(teamOf)).toEqual(['1', '2', '2']);
});

it('keeps the teams when players are renamed in the setup or leave during the game', async () => {
  await setUpTeams();
  await moveTo('Anna', 2);
  await moveTo('Ben', 1);
  await press('Anna');
  await type('lobby.playerName', 'Nina');
  await act(async () => dialogButton('common.save').click());
  expect(['Nina', 'Ben', 'Clara'].map(teamOf)).toEqual(['2', '1', '1']);
  await moveTo('Nina', 1);
  await moveTo('Ben', 2);
  await act(async () => startButton().click());
  const remove = (name: string) =>
    act(async () => {
      const chip = [...document.querySelectorAll('[role="dialog"] .MuiChip-root')].find(
        (c) => c.textContent === name,
      )!;
      chip
        .querySelector('.MuiChip-deleteIcon')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
  await menu('common.passAndPlay.players');
  await remove('Nina');
  await act(async () => dialogButton('common.passAndPlay.playersApply').click());
  // A new split of Ben and Clara would put Ben into team 1.
  expect(text()).toContain(`${t('turn')} ${t('team')} 1Clara`);

  await menu('common.passAndPlay.players');
  await remove('Ben');
  await act(async () => dialogButton('common.passAndPlay.playersApply').click());
  expect(text()).toContain(t('empty_team'));
  expect(startButton().disabled).toBe(true);
});
