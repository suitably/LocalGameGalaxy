// @vitest-environment happy-dom
/** Werewolf on one device shows the player list all games share, not a list of its own (#2645). */
import { act } from 'react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { beforeEach, expect, it, vi } from 'vitest';
import { HeaderLayoutProvider } from '../../context/HeaderLayoutContext';
import { TitleProvider } from '../../context/TitleContext';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { mountForTests } from '../../lib/testing/mountForTests';
import { isSavedGameData } from './logic/persistedGame';
import { INITIAL_STATE, type Player } from './logic/types';
import { WerewolfGame } from './WerewolfGame';

vi.mock('react-i18next', async (original) => {
  const t = (key: string) => key.split('.').pop()!;
  return {
    ...(await original<typeof import('react-i18next')>()),
    useTranslation: () => ({ t }),
  };
});
vi.mock('../../hooks/useWakeLock', () => ({ useWakeLock: () => {} }));
vi.mock('../../modules/party', () => {
  const invite = () => {};
  return { useInvitePlayers: () => invite };
});

const show = mountForTests();
beforeEach(() => localStorage.clear());

const openGame = () =>
  show(
    <ThemeProvider theme={createTheme()}>
      <TitleProvider>
        <HeaderLayoutProvider>
          <WerewolfGame />
        </HeaderLayoutProvider>
      </TitleProvider>
    </ThemeProvider>,
  );

/** A player as Werewolf stored it in its own list and in a running game. */
const player = (name: string): Player => ({
  id: `id-${name}`,
  name,
  role: null,
  isAlive: true,
  needsToAct: false,
  powerState: {},
});
const named = (names: string[]) => names.map((name) => ({ name }));
const shownNames = () =>
  [...document.querySelectorAll('.MuiChip-deletable')].map((chip) => chip.textContent);
const sharedNames = () =>
  storage.getJson<{ name: string }[]>(STORAGE_KEYS.LOCAL_ROSTER, []).map((entry) => entry.name);
const runningGame = () =>
  storage.getValidated(STORAGE_KEYS.WEREWOLF_STATE, isSavedGameData, null)?.state;

async function tap(label: string) {
  const button = [...document.querySelectorAll('button')].find((b) => b.textContent === label);
  if (!button) throw new Error(`no button "${label}" in: ${document.body.textContent}`);
  await act(async () => button.click());
}
async function addPlayer(name: string) {
  const input = document.querySelector<HTMLInputElement>('input[aria-label="playerName"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, name);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await tap('add');
}

const table = ['Ann', 'Ben', 'Cem', 'Dora', 'Emil'];

it('shows the players entered in another game and deals the roles to them', async () => {
  storage.setJson(STORAGE_KEYS.LOCAL_ROSTER, named(table));
  await openGame();
  expect(shownNames()).toEqual(table);
  await tap('start');
  expect(runningGame()?.phase).toBe('ROLE_REVEAL');
  const players = runningGame()!.players;
  expect(players.map((p) => p.name)).toEqual(table);
  expect(players.every((p) => p.role !== null && p.isAlive)).toBe(true);
  expect(new Set(players.map((p) => p.id)).size).toBe(table.length);
});

it('starts with as many default names as the game needs, like the other games', async () => {
  await openGame();
  expect(shownNames()).toEqual(['Player 1', 'Player 2', 'Player 3', 'Player 4']);
  await addPlayer('Ann');
  expect(shownNames()).toEqual(['Ann', 'Player 2', 'Player 3', 'Player 4']);
});

it('gives the other games the names entered here', async () => {
  storage.setJson(STORAGE_KEYS.LOCAL_ROSTER, named(table));
  await openGame();
  await addPlayer('Finn');
  expect(sharedNames()).toEqual([...table, 'Finn']);
});

it('takes over the list it stored itself before, and leaves that one alone', async () => {
  const old = table.map(player);
  storage.setJson(STORAGE_KEYS.WEREWOLF_SETUP_PLAYERS, old);
  await openGame();
  expect(shownNames()).toEqual(table);
  expect(sharedNames()).toEqual(table);
  await addPlayer('Finn');
  expect(storage.getJson(STORAGE_KEYS.WEREWOLF_SETUP_PLAYERS, null)).toEqual(old);
});

it('opens with a damaged old list', async () => {
  storage.setJson(STORAGE_KEYS.WEREWOLF_SETUP_PLAYERS, [null, 3, { id: 'x' }, player('Ann')]);
  await openGame();
  expect(shownNames()).toEqual(['Ann', 'Player 1', 'Player 2', 'Player 3']);
});

it('is back at the shared list after a game', async () => {
  storage.setJson(STORAGE_KEYS.LOCAL_ROSTER, named(table));
  const players = [
    { ...player('Ann'), role: 'WEREWOLF' },
    { ...player('Ben'), role: 'VILLAGER' },
    { ...player('Cem'), role: 'VILLAGER' },
  ];
  storage.setJson(STORAGE_KEYS.WEREWOLF_STATE, {
    state: { ...INITIAL_STATE, players, phase: 'VOTING', round: 1 },
    savedAt: '2026-12-31T00:00:00.000Z',
  });
  await openGame();
  await tap('continue_game');
  await tap('Ann');
  await tap('play_again');
  expect(shownNames()).toEqual(table);
});
