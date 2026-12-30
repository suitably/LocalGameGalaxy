// @vitest-environment happy-dom
/** Plays a night on one device: every role is called once, whatever an action does to the list (#1383). */
import { act, useReducer } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_ROLES } from '../logic/defaultRoles';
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
/** Who dies in the morning. */
let nightLog: string[] = [];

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
    nightLog = state.nightActionLog;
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
  tap('skip');
  expect(spoken).toEqual(['WEREWOLF', 'BLACK_WEREWOLF', 'WITCH', 'SEER']);
});

it('lets the witch use both potions in one night, in either order (#1634)', () => {
  startNight([player('Wolf', 'WEREWOLF'), witch, seer]);
  tap('Vera');
  tap('use_heal');
  tap('yes');
  tap('use_kill');
  tap('Vito');
  expect(spoken).toEqual(['WEREWOLF', 'WITCH', 'SEER']);

  act(() => root.unmount());
  startNight([player('Wolf', 'WEREWOLF'), witch, seer]);
  tap('Vito');
  tap('use_kill');
  tap('Selma');
  // The poisoned seer sits before the wolves' victim, but only the victim can be saved
  tap('use_heal');
  tap('yes');
  expect(nightLog).toEqual(['Selma']);
});

it('ends her turn after the poison when nobody can be saved', () => {
  startNight([player('Wolf', 'WEREWOLF'), blackWolf, witch, seer]);
  tap('skip');
  tap('use_kill');
  tap('Vito');
  expect(spoken).toEqual(['WEREWOLF', 'WITCH', 'SEER']);
});

it('stays with the witch when her poison gives the black werewolf a victim', () => {
  const dying = { ...villagers[0], powerState: { isDeadSoon: true } };
  startNight([blackWolf, witch, seer, { ...dying, id: 'Dora', name: 'Dora' }]);
  tap('skip');
  tap('use_kill');
  tap('Vito');
  tap('use_heal');
  tap('yes');
  expect(spoken).toEqual(['WEREWOLF', 'WITCH', 'SEER']);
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

it('calls a built-in role by its translated name when only its abilities were edited (#2339)', () => {
  const seer = DEFAULT_ROLES.find((r) => r.id === 'SEER')!;
  const abilities = [{ ...seer.abilities[0], usesPerGame: 1 }];
  startNight([player('Selma', 'SEER')], [{ ...seer, abilities }]);
  expect(spoken).toEqual(['SEER']);
  expect(host.querySelector('h4')!.textContent).toBe('SEER');
  expect(host.textContent).not.toContain(seer.description);
});
