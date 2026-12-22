import { describe, expect, it } from 'vitest';
import { gameReducer } from './gameReducer';
import { INITIAL_STATE, type GameState, type Player, type Role } from './types';
import { getWinningFaction } from './utils';
import { DEFAULT_ROLES } from './defaultRoles';

const mk = (id: string, role: Role, powerState: Player['powerState'] = {}): Player => ({
  id,
  name: id,
  role,
  isAlive: true,
  needsToAct: false,
  powerState,
});
const lovers = (a: Player, b: Player): Player[] => [
  { ...a, powerState: { ...a.powerState, loverIds: [b.id] } },
  { ...b, powerState: { ...b.powerState, loverIds: [a.id] } },
];
const winner = (...players: Player[]) => getWinningFaction(players, DEFAULT_ROLES);

const wolf = mk('w', 'WEREWOLF');
const wolf2 = mk('w2', 'WEREWOLF');
const white = mk('ww', 'WHITE_WEREWOLF');
const villager = mk('v', 'VILLAGER');
const villager2 = mk('v2', 'VILLAGER');

describe('lovers and White Werewolf wins', () => {
  it('mixed lovers win as the last two alive', () => {
    expect(winner(...lovers(wolf, villager))).toBe('LOVERS');
    expect(winner(...lovers(white, wolf))).toBe('LOVERS');
    expect(winner(...lovers(white, villager))).toBe('LOVERS');
  });

  it('counts infected players and a wolf-camp Wolfdog as wolves', () => {
    const infected = mk('i', 'WEREWOLF', { isInfected: true });
    const dog = mk('d', 'WOLFDOG', { chosenCamp: 'WEREWOLF' });
    expect(winner(...lovers(infected, wolf))).toBe('WEREWOLVES');
    expect(winner(...lovers(dog, wolf))).toBe('WEREWOLVES');
    expect(winner(...lovers(dog, villager))).toBe('LOVERS');
  });

  it('lets the camp win when both lovers share it', () => {
    expect(winner(...lovers(villager, villager2))).toBe('VILLAGERS');
    expect(winner(...lovers(wolf, wolf2))).toBe('WEREWOLVES');
  });

  it('the White Werewolf wins only as the sole survivor', () => {
    expect(winner(white)).toBe('WHITE_WEREWOLF');
    expect(winner(white, villager)).toBeNull();
    expect(winner(white, wolf)).toBeNull();
    expect(winner(white, wolf, villager)).toBeNull();
  });

  it('parity does not end the game while a mixed couple lives', () => {
    expect(winner(...lovers(wolf, villager), wolf2)).toBeNull();
    expect(winner(wolf, villager)).toBe('WEREWOLVES');
  });

  it('has no winner when nobody is left', () => {
    expect(winner({ ...villager, isAlive: false }, { ...wolf, isAlive: false })).toBe('NOBODY');
  });

  it('ends a game whose last two die together', () => {
    const [w, v] = lovers(wolf, villager);
    const state: GameState = { ...INITIAL_STATE, phase: 'VOTING', round: 2, players: [w, v] };
    const next = gameReducer(state, { type: 'KILL_PLAYER', id: 'v' });
    expect(next).toMatchObject({ phase: 'GAME_OVER', winner: 'NOBODY' });
  });
});

describe('witch poison and the Guardian', () => {
  const night: GameState = {
    ...INITIAL_STATE,
    phase: 'NIGHT',
    round: 2,
    players: [wolf, mk('wi', 'WITCH'), mk('p', 'VILLAGER', { isProtected: true }), villager],
  };

  it('kills a protected player, unlike the werewolves', () => {
    const kill = { type: 'KILL' as const, targetId: 'p' };
    const bitten = gameReducer(night, { type: 'NIGHT_ACTION', role: 'WEREWOLF', action: kill });
    expect(bitten.nightActionLog).toEqual([]);
    const poisoned = gameReducer(night, { type: 'NIGHT_ACTION', role: 'WITCH', action: kill });
    expect(poisoned.nightActionLog).toEqual(['p']);
  });
});
