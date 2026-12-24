// @vitest-environment happy-dom
/** Plays a night on one device: every role is called once, whatever an action does to the list (#1383). */
import { act, useReducer } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { afterEach, expect, it, vi } from 'vitest';
import { gameReducer } from '../logic/gameReducer';
import { INITIAL_STATE, type Player, type Role, type RoleDefinition } from '../logic/types';
import { NightPhase } from './NightPhase';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const spoken = vi.hoisted(() => [] as string[]);
vi.mock('react-i18next', async (original) => {
  const t = (key: string) => key.split('.').pop()!;
  return {
    ...(await original<typeof import('react-i18next')>()),
    useTranslation: () => ({ t }),
  };
});
vi.mock('../hooks/useTTS', () => {
  const speak = (text: string) => spoken.push(text.split('.')[0]);
  return { useTTS: () => ({ speak, enabled: true, setEnabled: () => {} }) };
});

const player = (id: string, role: Role, powerState: Player['powerState'] = {}): Player => ({
  id,
  name: id,
  role,
  isAlive: true,
  needsToAct: false,
  powerState,
});
const villagers = ['Vera', 'Vito', 'Vincent'].map((id) => player(id, 'VILLAGER'));

let root: Root;
let host: HTMLElement;

function startNight(players: Player[], customRoles: RoleDefinition[] = []) {
  spoken.length = 0;
  const Night = () => {
    const [state, dispatch] = useReducer(gameReducer, {
      ...INITIAL_STATE,
      players: [...players, ...villagers],
      customRoles,
      phase: 'NIGHT',
      round: 1,
    });
    return (
      <NightPhase
        players={state.players}
        customRoles={state.customRoles}
        round={state.round}
        nightActionLog={state.nightActionLog}
        turn={state.nightTurn}
        onNextPhase={() => {}}
        onNightAction={(action, role) => dispatch({ type: 'NIGHT_ACTION', action, role })}
        onTurn={(turn) => dispatch({ type: 'NIGHT_TURN', turn })}
      />
    );
  };
  host = document.createElement('div');
  root = createRoot(host);
  act(() =>
    root.render(
      <ThemeProvider theme={createTheme()}>
        <Night />
      </ThemeProvider>,
    ),
  );
}

function tap(label: string) {
  const button = [...host.querySelectorAll('button')].find((b) => b.textContent === label);
  if (!button) throw new Error(`no button "${label}" in: ${host.textContent}`);
  act(() => button.click());
}

const blackWolf = player('Bruno', 'BLACK_WEREWOLF', { hasInfected: true });
const witch = player('Wilma', 'WITCH', { hasHealPotion: true, hasKillPotion: true });
const seer = player('Selma', 'SEER');

afterEach(() => act(() => root.unmount()));

it('calls the werewolves after the thief stole a role', () => {
  startNight([player('Theo', 'THIEF'), player('Wolf', 'WEREWOLF'), seer]);
  tap('Vera');
  tap('next');
  tap('Vito');
  expect(spoken).toEqual(['THIEF', 'WEREWOLF', 'SEER']);
});

it('calls the seer after the witch healed the victim of a pack with a black werewolf', () => {
  startNight([blackWolf, witch, seer]);
  tap('Vera');
  tap('skip');
  tap('use_heal');
  tap('yes');
  expect(spoken).toEqual(['WEREWOLF', 'BLACK_WEREWOLF', 'WITCH', 'SEER']);
});

it('calls the witch after the black werewolf infected the victim', () => {
  startNight([blackWolf, witch, seer]);
  tap('Vera');
  tap('infect_victim');
  tap('skip');
  expect(spoken).toEqual(['WEREWOLF', 'BLACK_WEREWOLF', 'WITCH', 'SEER']);
});

it('lets a custom role finish its turn when its own action takes it off the list', () => {
  const custom: RoleDefinition = {
    id: 'MY_ROLE',
    name: 'Mine',
    description: '',
    icon: 'CUSTOM',
    alignment: 'VILLAGER',
    abilities: [{ type: 'INFECT', timing: 'EVERY_NIGHT', targetCount: 1 }],
    isCustom: true,
  };
  startNight([player('Wolf', 'WEREWOLF'), player('Mia', 'MY_ROLE')], [custom]);
  tap('skip');
  tap('ability_btn');
  tap('Mia');
  tap('finish_turn');
  expect(spoken).toEqual(['WEREWOLF', 'Mine', 'morning_coming']);
});
