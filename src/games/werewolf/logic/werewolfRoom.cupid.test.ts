import { describe, expect, it } from 'vitest';
import type { Role } from './types';
import {
  INITIAL_WEREWOLF_ROOM,
  currentNightRole,
  werewolfRoomReducer,
  type WerewolfRoomAction,
  type WerewolfRoomState,
} from './werewolfRoom';

const SEATS = ['host', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id.toUpperCase() }));
const run = (state: WerewolfRoomState, ...actions: WerewolfRoomAction[]) =>
  actions.reduce(werewolfRoomReducer, state);

function nightOne(roles: Role[]): WerewolfRoomState {
  const state = run(
    INITIAL_WEREWOLF_ROOM,
    { type: 'SETUP', hostId: 'host', players: SEATS.slice(0, roles.length) },
    { type: 'START', roles, narrator: false },
  );
  const fixed = {
    ...state,
    game: {
      ...state.game,
      players: state.game.players.map((p, i) => ({ ...p, role: roles[i], powerState: {} })),
    },
  };
  return run(fixed, ...fixed.game.players.map((p) => ({ type: 'SEEN' as const, playerId: p.id })));
}

describe('werewolf room audit 2', () => {
  it('LR-1: a malformed LINK_LOVERS (one target) does not use up the cupid turn', () => {
    const state = nightOne(['CUPID', 'WEREWOLF', 'VILLAGER', 'VILLAGER']);
    expect(currentNightRole(state)).toBe('CUPID');
    const next = werewolfRoomReducer(state, {
      type: 'NIGHT_ACTION',
      playerId: 'host',
      action: { type: 'LINK_LOVERS', targetIds: ['b'] as unknown as [string, string] },
    });
    expect(currentNightRole(next)).toBe('CUPID');
  });
});
