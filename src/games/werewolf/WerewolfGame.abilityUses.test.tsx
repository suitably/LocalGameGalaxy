// @vitest-environment happy-dom
/** Plays two nights on one device with a built-in role changed in the role editor (#1404). */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HeaderLayoutProvider } from '../../context/HeaderLayoutContext';
import { TitleProvider } from '../../context/TitleContext';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { DEFAULT_ROLES } from './logic/defaultRoles';
import { isSavedGameData } from './logic/persistedGame';
import { INITIAL_STATE, type Ability, type Player, type Role } from './logic/types';
import { WerewolfGame } from './WerewolfGame';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock('react-i18next', async (original) => {
  const t = (key: string, options?: { type?: string }) => options?.type ?? key.split('.').pop()!;
  return {
    ...(await original<typeof import('react-i18next')>()),
    useTranslation: () => ({ t }),
  };
});
vi.mock('./hooks/useTTS', () => {
  const speak = () => {};
  return { useTTS: () => ({ speak, enabled: false, setEnabled: () => {} }) };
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

let root: Root | undefined;

/** Continues a saved first night, which has no count of used abilities, like games saved before #1404. */
function continueNight(role: Role, change: (abilities: Ability[]) => Ability[] = (a) => a) {
  const builtIn = DEFAULT_ROLES.find((r) => r.id === role)!;
  storage.setJson(STORAGE_KEYS.WEREWOLF_STATE, {
    state: {
      ...INITIAL_STATE,
      players: [
        player('Wolf', 'WEREWOLF'),
        player('Edda', role),
        ...['V1', 'V2', 'V3', 'V4', 'V5', 'V6'].map((id) => player(id, 'VILLAGER')),
      ],
      customRoles: [{ ...builtIn, name: 'Edited', abilities: change(builtIn.abilities) }],
      phase: 'NIGHT',
      round: 1,
    },
    savedAt: '2026-12-24T00:00:00.000Z',
  });
  openGame();
}

/** Opens the page anew, as after a reload, and continues the saved game. */
function openGame() {
  act(() => root?.unmount());
  document.body.innerHTML = '';
  root = createRoot(document.body.appendChild(document.createElement('div')));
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
  tap('continue_game');
}

const findButton = (label: string) => {
  const button = [...document.querySelectorAll('button')].find((b) =>
    b.textContent!.startsWith(label),
  );
  if (!button) throw new Error(`no button "${label}" in: ${document.body.textContent}`);
  return button;
};
const tap = (label: string) => act(() => findButton(label).click());
const isEnabled = (label: string) => !findButton(label).disabled;

/** From the end of the edited role's turn to its turn in the next night. */
function nextNight() {
  act(() => vi.advanceTimersByTime(2000));
  const { state } = storage.getValidated(STORAGE_KEYS.WEREWOLF_STATE, isSavedGameData, null)!;
  expect(state.phase).toBe('DAY');
  storage.setJson(STORAGE_KEYS.WEREWOLF_STATE, {
    state: { ...state, phase: 'NIGHT', round: state.round + 1, nightActionLog: [] },
    savedAt: '2026-12-24T00:00:00.000Z',
  });
  openGame();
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

it('an edited witch uses each potion once per game', () => {
  continueNight('WITCH');
  tap('skip');
  tap('KILL');
  tap('V1');
  tap('skip');
  nextNight();
  tap('skip');
  expect([isEnabled('HEAL'), isEnabled('KILL')]).toEqual([true, false]);
  tap('HEAL');
  tap('V2');
  tap('finish_turn');
  nextNight();
  tap('skip');
  expect([isEnabled('HEAL'), isEnabled('KILL')]).toEqual([false, false]);
});

it('an edited black werewolf infects once per game', () => {
  continueNight('BLACK_WEREWOLF');
  tap('skip');
  tap('INFECT');
  tap('V1');
  tap('finish_turn');
  nextNight();
  tap('skip');
  expect(isEnabled('INFECT')).toBe(false);
});

it('one use on several targets counts once', () => {
  continueNight('SURVIVOR', ([protect]) => [{ ...protect, targetCount: 2 }]);
  for (const enabled of [true, true, false]) {
    expect(isEnabled('PROTECT')).toBe(enabled);
    if (!enabled) break;
    tap('PROTECT');
    tap('V1');
    tap('V2');
    tap('finish_turn');
    tap('skip');
    nextNight();
  }
});

it('an ability keeps its own count when another one is only for the first night', () => {
  continueNight('WITCH', ([heal, kill]) => [{ ...heal, timing: 'FIRST_NIGHT' }, kill]);
  tap('skip');
  tap('HEAL');
  tap('V1');
  tap('skip');
  nextNight();
  tap('skip');
  expect(isEnabled('KILL')).toBe(true);
});

it('an edited role without a limit acts every night', () => {
  continueNight('GUARDIAN');
  tap('PROTECT');
  tap('V1');
  tap('finish_turn');
  tap('skip');
  nextNight();
  expect(isEnabled('PROTECT')).toBe(true);
});
