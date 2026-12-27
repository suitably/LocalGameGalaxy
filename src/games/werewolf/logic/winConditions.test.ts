import { describe, expect, it } from 'vitest';
import { gameReducer } from './gameReducer';
import { INITIAL_STATE, type GameState, type Player, type Role } from './types';
import { getWinningFaction, inSameCamp } from './utils';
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
const ripper = mk('r', 'RIPPER');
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

describe('the White Werewolf and the Dorfmatratze as the last two (#2157)', () => {
  it('ends with her death at daybreak when she hides in its bed', () => {
    const night: GameState = {
      ...INITIAL_STATE,
      phase: 'NIGHT',
      round: 3,
      players: [white, mk('m', 'DORFMATRATZE'), { ...wolf, isAlive: false }],
    };
    const asleep = gameReducer(night, {
      type: 'NIGHT_ACTION',
      role: 'DORFMATRATZE',
      action: { type: 'SLEEP', targetId: 'ww' },
    });
    const killed = gameReducer(asleep, {
      type: 'NIGHT_ACTION',
      role: 'WEREWOLF',
      action: { type: 'KILL', targetId: 'm' },
    });
    const dawn = gameReducer(killed, { type: 'NEXT_PHASE' });
    expect(dawn).toMatchObject({ phase: 'GAME_OVER', winner: 'WHITE_WEREWOLF' });
  });
});

describe('Jack the Ripper wins (#1643)', () => {
  const voteOut = (id: string, ...players: Player[]) =>
    gameReducer(
      { ...INITIAL_STATE, phase: 'VOTING', round: 2, players },
      { type: 'KILL_PLAYER', id },
    );

  it('wins only as the sole survivor', () => {
    expect(winner(ripper)).toBe('RIPPER');
    expect(winner(ripper, villager)).toBeNull();
    expect(winner(ripper, villager, villager2)).toBeNull();
  });

  it('keeps the pack from winning while he lives', () => {
    expect(winner(ripper, wolf)).toBeNull();
    expect(winner(ripper, wolf, wolf2, villager)).toBeNull();
    expect(winner({ ...ripper, isAlive: false }, wolf)).toBe('WEREWOLVES');
  });

  it('and the White Werewolf do not block each other', () => {
    expect(winner(ripper, white)).toBeNull();
    expect(winner(ripper, { ...white, isAlive: false })).toBe('RIPPER');
    expect(winner({ ...ripper, isAlive: false }, white)).toBe('WHITE_WEREWOLF');
  });

  it('is a camp of his own for the couple rule', () => {
    expect(winner(...lovers(ripper, villager))).toBe('LOVERS');
    expect(winner(...lovers(ripper, wolf))).toBe('LOVERS');
    expect(winner(...lovers(ripper, villager), villager2)).toBeNull();
  });

  it('plays on after the last werewolf is voted out, until he is voted out too', () => {
    const night = voteOut('w', wolf, ripper, villager, villager2);
    expect(night).toMatchObject({ phase: 'NIGHT', winner: null });
    const end = voteOut('r', ...night.players);
    expect(end).toMatchObject({ phase: 'GAME_OVER', winner: 'VILLAGERS' });
  });

  it('wins at daybreak by killing the last other player', () => {
    const night: GameState = {
      ...INITIAL_STATE,
      phase: 'NIGHT',
      round: 3,
      players: [ripper, villager],
    };
    const killed = gameReducer(night, {
      type: 'NIGHT_ACTION',
      role: 'RIPPER',
      action: { type: 'KILL', targetId: 'v' },
    });
    expect(killed.phase).toBe('NIGHT');
    const dawn = gameReducer(killed, { type: 'NEXT_PHASE' });
    expect(dawn).toMatchObject({ phase: 'GAME_OVER', winner: 'RIPPER' });
  });

  it('wins against a Dorfmatratze who hides in his bed', () => {
    const night: GameState = {
      ...INITIAL_STATE,
      phase: 'NIGHT',
      round: 3,
      players: [ripper, mk('m', 'DORFMATRATZE')],
    };
    const asleep = gameReducer(night, {
      type: 'NIGHT_ACTION',
      role: 'DORFMATRATZE',
      action: { type: 'SLEEP', targetId: 'r' },
    });
    const killed = gameReducer(asleep, {
      type: 'NIGHT_ACTION',
      role: 'RIPPER',
      action: { type: 'KILL', targetId: 'm' },
    });
    const dawn = gameReducer(killed, { type: 'NEXT_PHASE' });
    expect(dawn).toMatchObject({ phase: 'GAME_OVER', winner: 'RIPPER' });
  });

  it('is in no camp with anybody for the Detective', () => {
    expect(inSameCamp(ripper, villager, DEFAULT_ROLES)).toBe(false);
    expect(inSameCamp(ripper, wolf, DEFAULT_ROLES)).toBe(false);
    expect(inSameCamp(ripper, white, DEFAULT_ROLES)).toBe(false);
    expect(inSameCamp(white, wolf, DEFAULT_ROLES)).toBe(false);
    expect(inSameCamp(villager, villager2, DEFAULT_ROLES)).toBe(true);
    expect(inSameCamp(wolf, wolf2, DEFAULT_ROLES)).toBe(true);
  });

  it('can still be hit by a hunter who dies as the last other player', () => {
    const shot = voteOut('h', ripper, mk('h', 'HUNTER'));
    expect(shot.phase).toBe('HUNTER_SHOT');
    const hit = gameReducer(shot, { type: 'HUNTER_SHOT', targetId: 'r' });
    expect(hit).toMatchObject({ phase: 'GAME_OVER', winner: 'NOBODY' });
    const missed = gameReducer(shot, { type: 'HUNTER_SHOT', targetId: '' });
    expect(missed).toMatchObject({ phase: 'GAME_OVER', winner: 'RIPPER' });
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
