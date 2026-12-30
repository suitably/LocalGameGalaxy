// @vitest-environment happy-dom
/** Plays the night turn of roles made or edited in the role editor against the reducer (#1636–#1639). */
import { act, useReducer } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_ROLES } from '../../logic/defaultRoles';
import { gameReducer } from '../../logic/gameReducer';
import {
  INITIAL_STATE,
  type Ability,
  type GameState,
  type Player,
  type Role,
  type RoleDefinition,
} from '../../logic/types';
import { isWerewolf } from '../../logic/utils';
import { DayPhase } from '../DayPhase';
import { RoleReveal } from '../RoleReveal';
import { CustomRoleNight } from './CustomRoleNight';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('react-i18next', async (original) => {
  const t = (key: string, options?: Record<string, unknown>) =>
    [key.split('.').pop()!, ...Object.values(options ?? {})].join(' ').trim();
  return {
    ...(await original<typeof import('react-i18next')>()),
    useTranslation: () => ({ t }),
  };
});
vi.mock('../../hooks/useTTS', () => {
  const speak = () => {};
  return { useTTS: () => ({ speak, enabled: false, setEnabled: () => {} }) };
});

let host: HTMLElement;
let root: Root;
let state: GameState;
beforeEach(() => {
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => act(() => root.unmount()));

const custom = (...abilities: Ability[]): RoleDefinition => ({
  id: 'uuid-1',
  name: 'Mystic',
  description: 'Knows things.',
  icon: 'CUSTOM',
  alignment: 'VILLAGER',
  abilities,
  isCustom: true,
});
const edited = (id: Role) => ({ ...DEFAULT_ROLES.find((r) => r.id === id)!, name: 'Edited' });
const everyNight = (type: Ability['type'], targetCount = 1): Ability => ({
  type,
  timing: 'EVERY_NIGHT',
  targetCount,
});
const table = (role: Role): Player[] =>
  Object.entries({ Ada: role, Wolf: 'WEREWOLF', Selma: 'SEER', Vera: 'VILLAGER', Vito: 'VILLAGER' })
    // Whoever has the role comes last: the handlers may not depend on the place at the table
    .reverse()
    .map(([id, r]) => ({
      id,
      name: id,
      role: r,
      isAlive: true,
      needsToAct: false,
      powerState: {},
    }));

const button = (label: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent!.startsWith(label));
const tap = (label: string) => {
  if (!button(label)) throw new Error(`no button "${label}" in: ${host.textContent}`);
  act(() => button(label)!.click());
};

function playTurn(def: RoleDefinition) {
  const Turn = () => {
    const [game, dispatch] = useReducer(gameReducer, {
      ...INITIAL_STATE,
      players: table(def.id),
      customRoles: [def],
      phase: 'NIGHT',
      round: 1,
    });
    state = game;
    return (
      <CustomRoleNight
        role={def}
        players={game.players}
        customRoles={game.customRoles}
        round={1}
        onUsedAbilities={() => {}}
        onNightAction={(action, role, ability) =>
          dispatch({ type: 'NIGHT_ACTION', action, role, ability })
        }
        onNext={() => {}}
      />
    );
  };
  act(() => root.render(<Turn />));
}
const powers = (id: string) => state.players.find((p) => p.id === id)!.powerState;

it('an edited Cupid links the two chosen players', () => {
  playTurn(edited('CUPID'));
  tap('ability_btn link_lovers 2');
  tap('Vera');
  tap('Vito');
  expect([powers('Vera').loverIds, powers('Vito').loverIds]).toEqual([['Vito'], ['Vera']]);
});

it('an edited Easter Bunny gives two eggs in one action', () => {
  playTurn(edited('EASTER_BUNNY'));
  tap('ability_btn give_egg 2');
  tap('Vera');
  tap('Vito');
  expect([powers('Vera').hasEgg, powers('Vito').hasEgg]).toEqual([true, true]);
  expect(state.nightDecisions).toHaveLength(1);
});

it('an edited Pyromaniac pours oil and burns without choosing anyone', () => {
  playTurn(edited('PYROMANIAC'));
  tap('ability_btn oil 2');
  tap('Vera');
  tap('Vito');
  tap('ability_btn burn 0');
  tap('confirm');
  expect(state.nightActionLog.sort()).toEqual(['Vera', 'Vito']);
});

it('an edited Seer sees the role before the turn goes on', () => {
  playTurn(edited('SEER'));
  tap('ability_btn check_role 1');
  tap('Wolf');
  expect(host.textContent).toContain('WEREWOLF');
  expect(state.nightDecisions).toEqual([]);
  tap('next');
  expect(state.nightDecisions).toEqual([
    { role: 'SEER', action: { type: 'CHECK_ROLE', targetId: 'Wolf' } },
  ]);
  expect(button('ability_btn check_role')).toBeDefined();
});

it('a typed icon keeps its size from the choice of ability to the result (#2373)', () => {
  const size = () =>
    [...host.querySelectorAll('span')].find((s) => s.textContent === '🔮')?.style.fontSize;
  playTurn({ ...custom(everyNight('CHECK_ROLE')), icon: '🔮' });
  expect(size()).toBe('4rem');
  tap('ability_btn check_role 1');
  expect(size()).toBe('4rem');
  tap('Wolf');
  expect(host.textContent).toContain('WEREWOLF');
  expect(size()).toBe('4rem');
});

it.each([
  ['Wolf', 'different_camps'],
  ['Vera', 'same_camp'],
])('an edited Detective compares %s and Vito: %s', (first, result) => {
  playTurn(edited('DETECTIVE'));
  tap('ability_btn compare_camps 2');
  tap(first);
  tap('Vito');
  expect(host.textContent).toContain(result);
  tap('next');
  expect(state.nightDecisions[0].action).toEqual({
    type: 'COMPARE_CAMPS',
    targetIds: [first, 'Vito'],
  });
});

it.each([
  ['werewolf', true],
  ['villager', false],
])('a role with "choose camp" that chooses %s: in the pack %s', (camp, inPack) => {
  for (const def of [edited('WOLFDOG'), custom(everyNight('CHOOSE_CAMP'))]) {
    playTurn(def);
    tap('ability_btn choose_camp 0');
    tap(camp);
    expect(
      isWerewolf(
        state.players.find((p) => p.id === 'Ada')!,
        [def],
      ),
    ).toBe(inPack);
    expect(powers('Vera')).toEqual({});
    act(() => root.unmount());
    root = createRoot(host);
  }
});

it('an ability to protect without a target protects the acting player', () => {
  playTurn(edited('SURVIVOR'));
  tap('ability_btn protect 0');
  tap('confirm');
  expect(powers('Ada')).toMatchObject({ isProtected: true, abilityUses: { 0: 1 } });
  expect(button('ability_btn protect')!.disabled).toBe(false);
  tap('ability_btn protect 0');
  tap('confirm');
  expect(button('ability_btn protect')!.disabled).toBe(true);
});

it('a custom role with "steal role" sees and gets the role', () => {
  playTurn(custom(everyNight('STEAL_ROLE', 3)));
  tap('ability_btn steal_role 1');
  tap('Selma');
  expect(host.textContent).toContain('SEER');
  tap('next');
  expect(state.players.find((p) => p.id === 'Ada')!.role).toBe('SEER');
  expect(state.players.find((p) => p.id === 'Selma')!.role).toBe('VILLAGER');
});

it('the role card and the night summary name a custom role, not its id', () => {
  const def = custom(everyNight('CHECK_ROLE'));
  const players = table(def.id).reverse();
  act(() =>
    root.render(<RoleReveal players={players} customRoles={[def]} onComplete={() => {}} />),
  );
  tap('reveal_role');
  expect(host.textContent).toContain('Mystic');
  expect(host.textContent).toContain('Knows things.');
  act(() =>
    root.render(
      <DayPhase
        players={players}
        round={1}
        customRoles={[def]}
        removedPlayerIds={[]}
        nightDecisions={[{ role: 'SEER', action: { type: 'CHECK_ROLE', targetId: 'Ada' } }]}
        onNextPhase={() => {}}
      />,
    ),
  );
  expect(host.textContent).toContain('check_role SEER Ada Mystic');
  expect(host.textContent).not.toContain('uuid-1');
});
