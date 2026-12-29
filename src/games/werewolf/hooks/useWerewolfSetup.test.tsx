// @vitest-environment happy-dom
/** The deal of the setup is never decided before anybody could play (#1632, #1633). */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { gameReducer } from '../logic/gameReducer';
import {
  INITIAL_STATE,
  type GameState,
  type Player,
  type Role,
  type RoleDefinition,
} from '../logic/types';
import { ROOM_ROLES } from '../logic/werewolfRoom';
import { useWerewolfSetup } from './useWerewolfSetup';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | undefined;
let setup: ReturnType<typeof useWerewolfSetup>;
let dealt: Role[] = [];

function open(
  playerCount: number,
  enabledRoles: Role[],
  numWerewolves: number,
  allowedRoles?: Role[],
  customRoles?: RoleDefinition[],
) {
  storage.setJson(STORAGE_KEYS.WEREWOLF_SETTINGS, { enabledRoles, numWerewolves });
  resize(playerCount, allowedRoles, customRoles);
}
function resize(playerCount: number, allowedRoles?: Role[], customRoles: RoleDefinition[] = []) {
  const Probe = () => {
    setup = useWerewolfSetup(
      Array(playerCount).fill(null),
      customRoles,
      (roles) => (dealt = roles),
      allowedRoles,
    );
    return null;
  };
  act(() => root?.unmount());
  root = createRoot(document.createElement('div'));
  act(() => root!.render(<Probe />));
}
const count = (role: Role) => dealt.filter((r) => r === role).length;

beforeEach(() => localStorage.clear());
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
});

describe('Wolfdog', () => {
  it('is dealt on top of the werewolves, and its choice does not end the first night', () => {
    open(5, ['WOLFDOG', 'CUPID', 'SEER'], 1);
    expect(setup.packMatchesOthers).toBe(false);
    setup.handleStart();
    expect([count('WEREWOLF'), count('WOLFDOG'), dealt.length]).toEqual([1, 1, 5]);

    const night: GameState = {
      ...INITIAL_STATE,
      phase: 'NIGHT',
      round: 1,
      players: dealt.map((role, i): Player => ({
        id: `p${i}`,
        name: `p${i}`,
        role,
        isAlive: true,
        needsToAct: false,
        powerState: {},
      })),
    };
    const linked = gameReducer(night, {
      type: 'NIGHT_ACTION',
      role: 'CUPID',
      action: { type: 'LINK_LOVERS', targetIds: ['p2', 'p4'] },
    });
    for (const camp of ['VILLAGER', 'WEREWOLF'] as const)
      expect(
        gameReducer(linked, {
          type: 'NIGHT_ACTION',
          role: 'WOLFDOG',
          action: { type: 'CHOOSE_CAMP', camp },
        }).phase,
      ).toBe('NIGHT');
  });

  it('is refused where joining the pack would end the game', () => {
    open(4, ['WOLFDOG'], 1);
    expect(setup.packMatchesOthers).toBe(true);
    open(4, ['SEER'], 1);
    expect(setup.packMatchesOthers).toBe(false);
  });
});

describe('room game', () => {
  it('deals a villager for a saved Little Girl and keeps her for the one-device game (#1644)', () => {
    open(5, ['SEER', 'LITTLE_GIRL'], 1, ROOM_ROLES);
    setup.handleStart();
    expect(count('LITTLE_GIRL')).toBe(0);
    expect(count('VILLAGER')).toBe(3);
    const saved = storage.getJson(STORAGE_KEYS.WEREWOLF_SETTINGS, { enabledRoles: [] as Role[] });
    expect(saved.enabledRoles).toContain('LITTLE_GIRL');
  });
});

describe('custom roles', () => {
  const moonPriest: RoleDefinition = {
    id: 'moon',
    name: 'Moon Priest',
    description: 'Prays',
    icon: 'CUSTOM',
    alignment: 'VILLAGER',
    abilities: [],
    isCustom: true,
  };

  it('deals a ticked one until it is deleted in the role editor (#2245)', () => {
    open(5, ['moon', 'SEER'], 1, undefined, [moonPriest]);
    setup.handleStart();
    expect([count('moon'), count('SEER'), count('VILLAGER')]).toEqual([1, 1, 2]);
    resize(5);
    setup.handleStart();
    expect([count('moon'), count('SEER'), count('VILLAGER')]).toEqual([0, 1, 3]);
  });

  it('does not count deleted ones left in the saved settings as too many roles (#2245)', () => {
    open(4, ['gone-1', 'gone-2', 'gone-3', 'gone-4'], 1);
    expect(setup.tooManyRoles).toBe(false);
    setup.handleStart();
    expect([count('WEREWOLF'), count('VILLAGER'), dealt.length]).toEqual([1, 3, 4]);
  });
});

describe('number of werewolves', () => {
  it('is cut to what the table allows and comes back with more players', () => {
    open(9, [], 3);
    expect(setup.numWerewolves).toBe(3);
    resize(5);
    expect(setup.numWerewolves).toBe(2);
    setup.handleStart();
    expect(count('WEREWOLF')).toBe(2);
    resize(9);
    expect(setup.numWerewolves).toBe(3);
  });

  it('counts on from the shown number, not from the stored one', () => {
    open(5, [], 7);
    act(() => setup.setNumWerewolves((prev) => prev - 1));
    expect(setup.numWerewolves).toBe(1);
  });

  it('reports special werewolf roles that no longer fit', () => {
    open(4, ['BLACK_WEREWOLF', 'WHITE_WEREWOLF'], 2);
    expect(setup.tooManyWerewolves).toBe(true);
  });

  it('ignores a base werewolf ticked when a changed one had a checkbox (#2246)', () => {
    open(5, ['WEREWOLF', 'WHITE_WEREWOLF'], 1);
    expect(setup.tooManyWerewolves).toBe(false);
    setup.handleStart();
    expect([count('WEREWOLF'), count('WHITE_WEREWOLF'), dealt.length]).toEqual([0, 1, 5]);
    open(5, ['WEREWOLF', 'SEER'], 2);
    setup.handleStart();
    expect([count('WEREWOLF'), count('SEER'), dealt.length]).toEqual([2, 1, 5]);
  });
});
