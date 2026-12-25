/** Roster, start, reset and restore: the actions around a game (#1603). */
import { describe, expect, it, vi } from 'vitest';
import { gameReducer } from './gameReducer';
import {
  INITIAL_STATE,
  type Action,
  type GameState,
  type PlayerPowerState,
  type Role,
  type RoleDefinition,
} from './types';

// Roles are dealt in the given order.
vi.mock('../../../lib/utils/shuffle', () => ({ shuffle: <T>(items: T[]) => [...items] }));

const run = (state: GameState, ...actions: Action[]) => actions.reduce(gameReducer, state);
const table = (count: number, state: GameState = INITIAL_STATE) =>
  run(
    state,
    ...Array.from({ length: count }, (_, i): Action => ({ type: 'ADD_PLAYER', name: `P${i}` })),
  );

const custom: RoleDefinition = {
  id: 'MY_ROLE',
  name: 'Mine',
  description: '',
  icon: 'CUSTOM',
  alignment: 'VILLAGER',
  abilities: [{ type: 'PROTECT', timing: 'EVERY_NIGHT', targetCount: 1, usesPerGame: 1 }],
  isCustom: true,
};

describe('roster', () => {
  it('adds, renames, removes and clears players', () => {
    const two = table(2);
    const [a, b] = two.players;
    expect(a).toMatchObject({ name: 'P0', role: null, isAlive: true, powerState: {} });
    expect(a.id).not.toBe(b.id);
    const renamed = run(two, { type: 'RENAME_PLAYER', id: b.id, name: 'Ben' });
    expect(renamed.players.map((p) => p.name)).toEqual(['P0', 'Ben']);
    expect(run(renamed, { type: 'REMOVE_PLAYER', id: a.id }).players).toEqual([
      { ...b, name: 'Ben' },
    ]);
    expect(run(renamed, { type: 'CLEAR_ALL_PLAYERS' }).players).toEqual([]);
  });
});

describe('START_GAME', () => {
  it.each<[Role, PlayerPowerState]>([
    ['VILLAGER', {}],
    ['WITCH', { hasHealPotion: true, hasKillPotion: true }],
    ['SURVIVOR', { protectionsLeft: 2 }],
    ['WISE', { canSurviveWerewolf: true }],
    ['BLACK_WEREWOLF', { hasInfected: true }],
  ])('%s starts with its powers', (role, powerState) => {
    const [player] = run(table(1), { type: 'START_GAME', roles: [role] }).players;
    expect(player).toMatchObject({ role, isAlive: true });
    expect(player.powerState).toEqual(powerState);
  });

  it('gives a custom role the powers of its abilities, with their limit', () => {
    const start = (abilities: RoleDefinition['abilities']) =>
      run(
        table(1),
        { type: 'SAVE_CUSTOM_ROLES', roles: [{ ...custom, abilities }] },
        { type: 'START_GAME', roles: ['MY_ROLE'] },
      ).players[0].powerState;
    expect(start(custom.abilities)).toEqual({ protectionsLeft: 1 });
    expect(start([{ type: 'PROTECT', timing: 'EVERY_NIGHT', targetCount: 1 }])).toEqual({
      protectionsLeft: 2,
    });
    const all = (['HEAL', 'KILL', 'INFECT'] as const).map((type) => ({
      type,
      timing: 'EVERY_NIGHT' as const,
      targetCount: 1,
    }));
    expect(start(all)).toEqual({ hasHealPotion: true, hasKillPotion: true, hasInfected: true });
  });

  it('opens the role reveal and makes everyone without a role a villager', () => {
    const state = run(table(3), { type: 'START_GAME', roles: ['WEREWOLF'] });
    expect(state).toMatchObject({ phase: 'ROLE_REVEAL', round: 0 });
    expect(state.currentTurnPlayerId).toBe(state.players[0].id);
    expect(state.players.map((p) => p.role)).toEqual(['WEREWOLF', 'VILLAGER', 'VILLAGER']);
  });

  it('does nothing without players', () => {
    expect(run(INITIAL_STATE, { type: 'START_GAME', roles: ['WEREWOLF'] })).toBe(INITIAL_STATE);
  });
});

it('RESET_GAME keeps players and custom roles and clears everything of the game', () => {
  const started = run(
    table(2),
    { type: 'SAVE_CUSTOM_ROLES', roles: [custom] },
    { type: 'START_GAME', roles: ['WEREWOLF', 'WITCH'] },
  );
  const over: GameState = {
    ...started,
    players: started.players.map((p) => ({ ...p, isAlive: false })),
    phase: 'GAME_OVER',
    round: 3,
    winner: 'NOBODY',
    nightActionLog: [started.players[0].id],
    nightDecisions: [{ role: 'WEREWOLF', action: { type: 'NONE' } }],
    pendingHunterIds: [started.players[1].id],
  };
  expect(run(over, { type: 'RESET_GAME' })).toEqual({
    ...INITIAL_STATE,
    customRoles: [custom],
    players: started.players.map(({ id, name }) => ({
      id,
      name,
      role: null,
      isAlive: true,
      needsToAct: false,
      powerState: {},
    })),
  });
});

describe('RESTORE_STATE', () => {
  it('takes over the saved game', () => {
    const saved = { ...table(2), phase: 'DAY' as const, round: 2, customRoles: [custom] };
    expect(run(INITIAL_STATE, { type: 'RESTORE_STATE', state: saved })).toEqual(saved);
  });

  it('fills the fields that older saves lack', () => {
    const old: Partial<GameState> = table(2);
    delete old.customRoles;
    delete old.nightDecisions;
    const restored = run(INITIAL_STATE, { type: 'RESTORE_STATE', state: old as GameState });
    expect(restored).toMatchObject({ customRoles: [], nightDecisions: [] });
    expect(restored.players).toEqual(old.players);
  });
});
