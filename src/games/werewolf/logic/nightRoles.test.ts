import { describe, it, expect } from 'vitest';
import {
  getActiveAbilities,
  getNextNightRole,
  getNightRolesToAct,
  getRoleOnTurn,
} from './nightRoles';
import type { Player, Role, RoleDefinition } from './types';

const player = (id: string, role: string, isAlive = true, powerState = {}): Player => ({
  id,
  name: id,
  role,
  isAlive,
  needsToAct: false,
  powerState,
});

const custom = (abilities: RoleDefinition['abilities']): RoleDefinition => ({
  id: 'MY_ROLE',
  name: 'My role',
  description: '',
  icon: 'CUSTOM',
  alignment: 'VILLAGER',
  abilities,
  isCustom: true,
});

describe('nightRoles', () => {
  it('orders standard roles and skips first-night roles after round 1', () => {
    const players = [player('a', 'WEREWOLF'), player('b', 'CUPID'), player('c', 'SEER')];
    expect(getNightRolesToAct(players, [], 1, [])).toEqual(['CUPID', 'WEREWOLF', 'SEER']);
    expect(getNightRolesToAct(players, [], 2, [])).toEqual(['WEREWOLF', 'SEER']);
  });

  it('skips dead role holders but keeps the werewolf slot while a wolf lives', () => {
    const players = [player('a', 'WEREWOLF'), player('b', 'SEER', false)];
    expect(getNightRolesToAct(players, [], 2, [])).toEqual(['WEREWOLF']);
  });

  it('lets the black werewolf act only with infection power and a victim', () => {
    const players = [
      player('a', 'WEREWOLF'),
      player('b', 'BLACK_WEREWOLF', true, { hasInfected: true }),
    ];
    expect(getNightRolesToAct(players, [], 2, [])).toEqual(['WEREWOLF']);
    expect(getNightRolesToAct(players, [], 2, ['x'])).toEqual(['WEREWOLF', 'BLACK_WEREWOLF']);
  });

  it('appends alive custom roles that have an active ability', () => {
    const def = custom([{ type: 'KILL', timing: 'ROUND_NUMBER', roundNumber: 2, targetCount: 1 }]);
    const players = [player('a', 'WEREWOLF'), player('b', 'MY_ROLE')];
    expect(getNightRolesToAct(players, [def], 1, [])).toEqual(['WEREWOLF']);
    expect(getNightRolesToAct(players, [def], 2, [])).toEqual(['WEREWOLF', 'MY_ROLE']);
  });

  describe('getNextNightRole (#1383)', () => {
    it('starts with the first role and ends after the last', () => {
      expect(getNextNightRole(['WEREWOLF', 'SEER'], [], null)).toBe('WEREWOLF');
      expect(getNextNightRole(['WEREWOLF', 'SEER'], [], 'WEREWOLF')).toBe('SEER');
      expect(getNextNightRole(['WEREWOLF', 'SEER'], [], 'SEER')).toBeUndefined();
      expect(getNextNightRole([], [], null)).toBeUndefined();
    });

    it.each([
      ['the thief stole a role', ['WEREWOLF', 'SEER'], 'THIEF', 'WEREWOLF'],
      ['the witch healed the victim', ['WEREWOLF', 'WITCH', 'SEER'], 'WITCH', 'SEER'],
      ['the victim was infected', ['WEREWOLF', 'WITCH', 'SEER'], 'BLACK_WEREWOLF', 'WITCH'],
    ])('skips nobody when %s', (_when, rolesToAct, lastCalled, next) => {
      expect(getNextNightRole(rolesToAct, [], lastCalled)).toBe(next);
    });

    it('calls the black werewolf once the wolves have a victim', () => {
      expect(getNextNightRole(['WEREWOLF', 'BLACK_WEREWOLF', 'SEER'], [], 'WEREWOLF')).toBe(
        'BLACK_WEREWOLF',
      );
    });

    it('calls custom roles last', () => {
      const mine = custom([]);
      expect(getNextNightRole(['SEER', 'MY_ROLE'], [mine], 'SEER')).toBe('MY_ROLE');
      expect(getNextNightRole(['SEER', 'MY_ROLE'], [mine], 'MY_ROLE')).toBeUndefined();
    });

    it.each(['THIEF', 'BLACK_WEREWOLF', 'SEER'])(
      'calls an edited built-in %s once, at its place, also when the built-in one would sleep',
      (id) => {
        const edited = {
          ...custom([{ type: 'KILL', timing: 'EVERY_NIGHT', targetCount: 1 }]),
          id,
        };
        const players = ['WEREWOLF', 'WITCH', 'SEER', id].map((role, i) => player(`${i}`, role));
        const called: string[] = [];
        for (let last: string | null = null; called.length < 9; called.push(last)) {
          const toAct = getNightRolesToAct(players, [edited], 2, []);
          last = getNextNightRole(toAct, [edited], last) ?? null;
          if (last === null) break;
        }
        expect(called).toEqual(
          {
            THIEF: ['THIEF', 'WEREWOLF', 'WITCH', 'SEER'],
            BLACK_WEREWOLF: ['WEREWOLF', 'BLACK_WEREWOLF', 'WITCH', 'SEER'],
            SEER: ['WEREWOLF', 'WITCH', 'SEER'],
          }[id],
        );
      },
    );
  });

  it('gives the turn to the role called last until it is done, even when it is off the list', () => {
    const toAct: Role[] = ['WEREWOLF', 'SEER'];
    expect(getRoleOnTurn(toAct, [], undefined)).toBe('WEREWOLF');
    expect(getRoleOnTurn(toAct, [], { role: 'GUARDIAN', done: false })).toBe('GUARDIAN');
    expect(getRoleOnTurn(toAct, [], { role: 'GUARDIAN', done: true })).toBe('WEREWOLF');
    expect(getRoleOnTurn(toAct, [], { role: 'SEER', done: true })).toBeUndefined();
  });

  it('filters abilities by timing', () => {
    const def = custom([
      { type: 'KILL', timing: 'FIRST_NIGHT', targetCount: 1 },
      { type: 'HEAL', timing: 'EVERY_NIGHT', targetCount: 1 },
    ]);
    expect(getActiveAbilities(def, 1)).toHaveLength(2);
    expect(getActiveAbilities(def, 2).map((a) => a.type)).toEqual(['HEAL']);
  });
});
