// @vitest-environment happy-dom
/** Reloads the page in the middle of a night on one device and taps Continue (#1403). */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HeaderLayoutProvider } from '../../context/HeaderLayoutContext';
import { TitleProvider } from '../../context/TitleContext';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import de from '../../../public/locales/de/translation.json';
import en from '../../../public/locales/en/translation.json';
import { DEFAULT_ROLES } from './logic/defaultRoles';
import { isSavedGameData } from './logic/persistedGame';
import {
  INITIAL_STATE,
  type GameState,
  type Player,
  type Role,
  type RoleDefinition,
} from './logic/types';
import { WerewolfGame } from './WerewolfGame';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const spoken = vi.hoisted(() => [] as string[]);
vi.mock('react-i18next', async (original) => {
  const t = (key: string, options?: { type?: string; winner?: string }) =>
    options?.type ?? options?.winner ?? key.split('.').pop()!;
  return {
    ...(await original<typeof import('react-i18next')>()),
    useTranslation: () => ({ t }),
  };
});
vi.mock('./hooks/useTTS', () => {
  const speak = (text: string) => spoken.push(text.split('.')[0]);
  return { useTTS: () => ({ speak, enabled: true, setEnabled: () => {} }) };
});
vi.mock('../../hooks/useWakeLock', () => ({ useWakeLock: () => {} }));
vi.mock('../../modules/party', () => {
  const invite = () => {};
  return { useInvitePlayers: () => invite };
});

const player = (id: string, role: Role): Player => ({
  id,
  name: id,
  role,
  isAlive: true,
  needsToAct: false,
  powerState: {},
});
const table = [
  player('Gwen', 'GUARDIAN'),
  player('Wolf', 'WEREWOLF'),
  player('Selma', 'SEER'),
  ...['Vera', 'Vito', 'Vincent'].map((id) => player(id, 'VILLAGER')),
];

let root: Root | undefined;
let host: HTMLElement;

const saveGame = (state: Partial<GameState>) =>
  storage.setJson(STORAGE_KEYS.WEREWOLF_STATE, {
    state: { ...INITIAL_STATE, players: table, phase: 'NIGHT', round: 1, ...state },
    savedAt: '2026-12-24T00:00:00.000Z',
  });
const savedState = () =>
  storage.getValidated(STORAGE_KEYS.WEREWOLF_STATE, isSavedGameData, null)!.state;

function tap(label: string) {
  const button = [...document.querySelectorAll('button')].find((b) => b.textContent === label);
  if (!button) throw new Error(`no button "${label}" in: ${document.body.textContent}`);
  act(() => button.click());
}

/** Opens the page anew, as after a reload. */
function openPage() {
  act(() => root?.unmount());
  document.body.innerHTML = '';
  spoken.length = 0;
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() =>
    root!.render(
      <ThemeProvider theme={createTheme()}>
        <TitleProvider>
          <HeaderLayoutProvider>
            <WerewolfGame />
          </HeaderLayoutProvider>
        </TitleProvider>
      </ThemeProvider>,
    ),
  );
}

/** Opens the page anew and continues the saved game. */
function reload() {
  openPage();
  tap('continue_game');
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  vi.useRealTimers();
});

it('goes on with the role whose turn it was, also after a skipped role', () => {
  saveGame({});
  reload();
  tap('skip');
  expect(spoken).toEqual(['GUARDIAN', 'WEREWOLF']);
  reload();
  expect(spoken).toEqual(['WEREWOLF']);
  tap('Vera');
  reload();
  expect(spoken).toEqual(['SEER']);
  expect(savedState().nightActionLog).toEqual(['Vera']);
});

it('lets the morning come when the last role was done before the reload', () => {
  saveGame({});
  reload();
  tap('skip');
  tap('skip');
  tap('skip');
  reload();
  expect(spoken).toEqual(['morning_coming']);
  act(() => vi.advanceTimersByTime(2000));
  expect(savedState().phase).toBe('DAY');
});

it('starts the next night with the first role', () => {
  saveGame({});
  reload();
  tap('skip');
  tap('skip');
  tap('skip');
  act(() => vi.advanceTimersByTime(2000));
  saveGame({ ...savedState(), phase: 'VOTING' });
  reload();
  tap('Vito');
  expect(savedState()).toMatchObject({ phase: 'NIGHT', round: 2 });
  expect(spoken.at(-1)).toBe('GUARDIAN');
});

it('keeps the used abilities of a custom role, and its turn when an ability took it off the list', () => {
  const custom: RoleDefinition = {
    id: 'MY_ROLE',
    name: 'Mine',
    description: '',
    icon: 'CUSTOM',
    alignment: 'VILLAGER',
    abilities: [
      { type: 'INFECT', timing: 'EVERY_NIGHT', targetCount: 1 },
      { type: 'CHECK_ROLE', timing: 'EVERY_NIGHT', targetCount: 1 },
    ],
    isCustom: true,
  };
  saveGame({ players: [...table, player('Mia', 'MY_ROLE')], customRoles: [custom] });
  reload();
  tap('skip');
  tap('skip');
  tap('skip');
  tap('infect');
  tap('Mia');
  reload();
  expect(spoken).toEqual(['Mine']);
  const abilities = [...document.querySelectorAll('button')].filter((b) =>
    ['infect', 'check_role'].includes(b.textContent!),
  );
  expect(abilities.map((b) => [b.textContent, b.disabled])).toEqual([
    ['infect', true],
    ['check_role', false],
  ]);
});

it('opens a night saved before the turn was kept, from its first role', () => {
  saveGame({ nightActionLog: ['Vera'] });
  expect(savedState()).not.toHaveProperty('nightTurn');
  reload();
  expect(spoken).toEqual(['GUARDIAN']);
  tap('skip');
  expect(spoken).toEqual(['GUARDIAN', 'WEREWOLF']);
});

it('names the phase of the saved game in words (#1646)', () => {
  saveGame({ phase: 'HUNTER_SHOT' });
  openPage();
  expect(document.querySelector('[role="dialog"]')!.textContent).toContain('HUNTER_SHOT');
  const keys = Object.keys(en.games.werewolf.continue.phases);
  expect(keys).toEqual(['ROLE_REVEAL', 'NIGHT', 'DAY', 'VOTING', 'HUNTER_SHOT']);
  expect(Object.keys(de.games.werewolf.continue.phases)).toEqual(keys);
});

it('does not ask to continue a finished game (#1646)', () => {
  saveGame({ phase: 'GAME_OVER', winner: 'VILLAGERS' });
  openPage();
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(storage.get(STORAGE_KEYS.WEREWOLF_STATE)).toBeFalsy();
});

it('drops the saved game once it is over (#1646)', () => {
  saveGame({ phase: 'VOTING' });
  reload();
  tap('Wolf');
  expect(document.body.textContent).toContain('game_over');
  expect(storage.get(STORAGE_KEYS.WEREWOLF_STATE)).toBeFalsy();
});

it.each([
  ['the hunter who shoots', 'HUNTER', 'Sharpshooter'],
  ['the angel who wins', 'ANGEL', 'Seraph'],
])('%s has the name from the role editor (#2356)', (_, id, name) => {
  const changed = { ...DEFAULT_ROLES.find((r) => r.id === id)!, name };
  saveGame({ players: [...table, player('Mia', id)], customRoles: [changed], phase: 'VOTING' });
  reload();
  tap('Mia');
  expect(document.body.textContent).toContain(name);
  expect(document.body.textContent).not.toContain(id);
});
