import { describe, expect, it } from 'vitest';
import { isAbilityUsedUp } from './abilityUses';
import { DEFAULT_ROLES } from './defaultRoles';
import { gameReducer } from './gameReducer';
import { INITIAL_STATE, type GameState, type Player, type Role } from './types';

const mk = (id: string, role: Role): Player => ({
  id,
  name: id,
  role,
  isAlive: true,
  needsToAct: false,
  powerState: {},
});
const witch = { ...DEFAULT_ROLES.find((r) => r.id === 'WITCH')!, name: 'Edited' };
const [heal, kill] = witch.abilities;
const night: GameState = {
  ...INITIAL_STATE,
  players: [mk('t', 'THIEF'), mk('h', 'WITCH'), mk('w', 'WEREWOLF'), mk('v', 'VILLAGER')],
  customRoles: [witch],
  phase: 'NIGHT',
  round: 1,
};
const poison = (state: GameState, ability?: number) =>
  gameReducer(state, {
    type: 'NIGHT_ACTION',
    action: { type: 'KILL', targetId: 'v' },
    role: 'WITCH',
    ability,
  });

describe('uses per game of an edited role', () => {
  it('uses up only the ability that was used', () => {
    const { players } = poison(night, 1);
    expect(isAbilityUsedUp(night.players, witch, kill)).toBe(false);
    expect(isAbilityUsedUp(players, witch, kill)).toBe(true);
    expect(isAbilityUsedUp(players, witch, heal)).toBe(false);
  });

  it('counts nothing for an action without an ability, as built-in roles and phones send it', () => {
    expect(poison(night).players.some((p) => p.powerState.abilityUses)).toBe(false);
  });

  it('never uses up an ability without a limit', () => {
    const unlimited = { ...witch, abilities: [heal, { ...kill, usesPerGame: undefined }] };
    const { players } = poison(night, 1);
    expect(isAbilityUsedUp(players, unlimited, unlimited.abilities[1])).toBe(false);
  });

  it('gives the thief the stolen role with every use left', () => {
    const { players } = gameReducer(poison(night, 1), {
      type: 'NIGHT_ACTION',
      action: { type: 'STEAL_ROLE', targetId: 'h' },
      role: 'THIEF',
    });
    expect(players.find((p) => p.id === 't')!.role).toBe('WITCH');
    expect(isAbilityUsedUp(players, witch, kill)).toBe(false);
  });
});

describe('uses per game of an edited werewolf pack', () => {
  const kills = { type: 'KILL', timing: 'EVERY_NIGHT', targetCount: 1, usesPerGame: 1 } as const;
  const pack = { ...DEFAULT_ROLES.find((r) => r.id === 'WEREWOLF')!, abilities: [kills] };
  const infect = (state: GameState, targetId: string) =>
    gameReducer(state, {
      type: 'NIGHT_ACTION',
      action: { type: 'INFECT', targetId },
      role: 'BLACK_WEREWOLF',
    });

  it('does not count the uses of the old role of an infected player', () => {
    const { players } = infect(poison(night, 0), 'h');
    const newcomer = players.find((p) => p.id === 'h')!;
    expect(newcomer).toMatchObject({ role: 'WEREWOLF', powerState: { isInfected: true } });
    expect(newcomer.powerState.abilityUses).toBeUndefined();
    expect(isAbilityUsedUp(players, pack, kills)).toBe(false);
  });

  it('stays used up when someone joins, also when the newcomer is the last one alive', () => {
    const used = gameReducer(night, {
      type: 'NIGHT_ACTION',
      action: { type: 'KILL', targetId: 'v' },
      role: 'WEREWOLF',
      ability: 0,
    });
    const { players } = infect(used, 'h');
    expect(isAbilityUsedUp(players, pack, kills)).toBe(true);
    const last = players.map((p) => (p.id === 'w' ? { ...p, isAlive: false } : p));
    expect(isAbilityUsedUp(last, pack, kills)).toBe(true);
  });
});
