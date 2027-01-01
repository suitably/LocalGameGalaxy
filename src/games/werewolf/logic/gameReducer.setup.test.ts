/** Start, reset and restore: the actions around a game (#1603). */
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
const seats = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
const start = (count: number, roles: Role[]): Action => ({
  type: 'START_GAME',
  roles,
  players: seats(count),
});

const custom: RoleDefinition = {
  id: 'MY_ROLE',
  name: 'Mine',
  description: '',
  icon: 'CUSTOM',
  alignment: 'VILLAGER',
  abilities: [{ type: 'PROTECT', timing: 'EVERY_NIGHT', targetCount: 1, usesPerGame: 1 }],
  isCustom: true,
};

describe('START_GAME', () => {
  it.each<[Role, PlayerPowerState]>([
    ['VILLAGER', {}],
    ['WITCH', { hasHealPotion: true, hasKillPotion: true }],
    ['SURVIVOR', { protectionsLeft: 2 }],
    ['WISE', { canSurviveWerewolf: true }],
    ['BLACK_WEREWOLF', { hasInfected: true }],
  ])('%s starts with its powers', (role, powerState) => {
    const [player] = run(INITIAL_STATE, start(1, [role])).players;
    expect(player).toMatchObject({ role, isAlive: true });
    expect(player.powerState).toEqual(powerState);
  });

  it('gives a custom role the powers of its abilities, with their limit', () => {
    const powers = (abilities: RoleDefinition['abilities']) =>
      run(
        INITIAL_STATE,
        { type: 'SAVE_CUSTOM_ROLES', roles: [{ ...custom, abilities }] },
        start(1, ['MY_ROLE']),
      ).players[0].powerState;
    expect(powers(custom.abilities)).toEqual({ protectionsLeft: 1 });
    expect(powers([{ type: 'PROTECT', timing: 'EVERY_NIGHT', targetCount: 1 }])).toEqual({
      protectionsLeft: 2,
    });
    const all = (['HEAL', 'KILL', 'INFECT'] as const).map((type) => ({
      type,
      timing: 'EVERY_NIGHT' as const,
      targetCount: 1,
    }));
    expect(powers(all)).toEqual({ hasHealPotion: true, hasKillPotion: true, hasInfected: true });
  });

  it('opens the role reveal and makes everyone without a role a villager', () => {
    const state = run(INITIAL_STATE, start(3, ['WEREWOLF']));
    expect(state).toMatchObject({ phase: 'ROLE_REVEAL', round: 0 });
    expect(state.currentTurnPlayerId).toBe('p0');
    expect(state.players.map(({ id, name }) => ({ id, name }))).toEqual(seats(3));
    expect(state.players.map((p) => p.role)).toEqual(['WEREWOLF', 'VILLAGER', 'VILLAGER']);
  });

  it('does nothing without players', () => {
    expect(run(INITIAL_STATE, start(0, ['WEREWOLF']))).toBe(INITIAL_STATE);
  });
});

it('RESET_GAME keeps the custom roles and clears everything of the game', () => {
  const started = run(
    INITIAL_STATE,
    { type: 'SAVE_CUSTOM_ROLES', roles: [custom] },
    start(2, ['WEREWOLF', 'WITCH']),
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
  });
});

describe('RESTORE_STATE', () => {
  it('takes over the saved game', () => {
    const saved = {
      ...run(INITIAL_STATE, start(2, ['WEREWOLF'])),
      phase: 'DAY' as const,
      round: 2,
      customRoles: [custom],
    };
    expect(run(INITIAL_STATE, { type: 'RESTORE_STATE', state: saved })).toEqual(saved);
  });

  it('fills the fields that older saves lack', () => {
    const old: Partial<GameState> = run(INITIAL_STATE, start(2, ['WEREWOLF']));
    delete old.customRoles;
    delete old.nightDecisions;
    const restored = run(INITIAL_STATE, { type: 'RESTORE_STATE', state: old as GameState });
    expect(restored).toMatchObject({ customRoles: [], nightDecisions: [] });
    expect(restored.players).toEqual(old.players);
  });
});
