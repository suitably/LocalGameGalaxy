import { describe, expect, it } from 'vitest';
import type { Role } from './types';
import {
  INITIAL_WEREWOLF_ROOM,
  currentNightRole,
  werewolfRoomAllows,
  werewolfRoomReducer,
  type WerewolfRoomAction,
  type WerewolfRoomState,
} from './werewolfRoom';
import { werewolfRoomView } from './werewolfRoomView';

const SEATS = ['host', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id.toUpperCase() }));

const run = (state: WerewolfRoomState, ...actions: WerewolfRoomAction[]) =>
  actions.reduce(werewolfRoomReducer, state);

/** A started game with roles set by seat (the engine shuffles them). */
function started(roles: Role[]): WerewolfRoomState {
  const state = run(
    INITIAL_WEREWOLF_ROOM,
    { type: 'SETUP', hostId: 'host', players: SEATS },
    { type: 'START', roles, narrator: false },
  );
  const players = state.game.players.map((p, i) => ({
    ...p,
    role: roles[i],
    powerState: roles[i] === 'WITCH' ? { hasHealPotion: true, hasKillPotion: true } : {},
  }));
  return { ...state, game: { ...state.game, players } };
}

const ROLES: Role[] = ['WEREWOLF', 'SEER', 'WITCH', 'VILLAGER', 'VILLAGER'];
const skip = (target?: string): WerewolfRoomAction => ({ type: 'SKIP_PLAYER', target });
const skipAll = (state: WerewolfRoomState, ...ids: string[]) => run(state, ...ids.map(skip));
const night = (roles = ROLES) => skipAll(started(roles), 'host', 'b', 'c', 'd', 'e');
/** Three skipped calls: nobody dies. */
const day = (roles = ROLES) => run(night(roles), skip(), skip(), skip());
const voting = () => skipAll(day(), 'host', 'b', 'c');

describe('werewolf room: host skips', () => {
  it('is rejected when a guest sends it', () => {
    const state = started(ROLES);
    expect(werewolfRoomAllows(state, skip('b'), 'b', 'host')).toBe(false);
    expect(werewolfRoomAllows(state, skip(), 'c', 'host')).toBe(false);
    expect(werewolfRoomAllows(state, skip('b'), 'host', 'host')).toBe(true);
  });

  it('does nothing in setup or once the game is over', () => {
    expect(run(INITIAL_WEREWOLF_ROOM, skip())).toBe(INITIAL_WEREWOLF_ROOM);
    const over = { ...day(), game: { ...day().game, phase: 'GAME_OVER' as const } };
    expect(run(over, skip())).toBe(over);
  });

  it('counts unread role cards until the night falls', () => {
    const state = skipAll(started(ROLES), 'b', 'c');
    expect(werewolfRoomView(state, null).waiting).toEqual(['host', 'd', 'e']);
    expect(run(state, skip('b'))).toBe(state);
    expect(run(state, skip())).toBe(state);
    expect(skipAll(state, 'host', 'd', 'e').game.phase).toBe('NIGHT');
  });

  it('skips one night call at a time without saying who is up', () => {
    let state = night();
    expect(currentNightRole(state)).toBe('WEREWOLF');
    expect(werewolfRoomView(state, null).waiting).toEqual([]);
    expect(werewolfRoomView(state, 0).waiting).toEqual([]);
    state = run(state, skip());
    expect(currentNightRole(state)).toBe('WITCH');
    state = run(state, skip());
    expect(currentNightRole(state)).toBe('SEER');
    state = run(state, skip());
    expect(state.game.phase).toBe('DAY');
    expect(state.game.players.every((p) => p.isAlive)).toBe(true);
    // The skipped witch keeps both potions.
    expect(state.game.players[2].powerState).toMatchObject({
      hasHealPotion: true,
      hasKillPotion: true,
    });
  });

  it('ignores a day skip that arrives at night', () => {
    const state = night();
    expect(run(state, skip('b'))).toBe(state);
  });

  it('keeps the picks the pack already made', () => {
    const state = run(
      night(['WEREWOLF', 'WEREWOLF', 'VILLAGER', 'VILLAGER', 'VILLAGER']),
      { type: 'NIGHT_ACTION', playerId: 'b', action: { type: 'KILL', targetId: 'd' } },
      skip(),
    );
    expect(state.game.players.find((p) => p.id === 'd')?.isAlive).toBe(false);
  });

  it('starts the vote by skipping unready players, who are asked again next day', () => {
    const state = skipAll(day(), 'host', 'b');
    expect(state.game.phase).toBe('DAY');
    expect(werewolfRoomView(state, null).waiting).toEqual(['c', 'd', 'e']);
    expect(run(state, skip('c')).game.phase).toBe('VOTING');
  });

  it('lets a skipped voter abstain, or still vote while the vote is open', () => {
    const state = run(voting(), skip('b'));
    expect(werewolfRoomView(state, null).waiting).toEqual(['host', 'c', 'd', 'e']);
    expect(run(state, skip('b'))).toBe(state);
    const back = run(state, { type: 'VOTE', playerId: 'b', target: 'c' });
    expect(back.votes.b).toBe('c');
  });

  it('decides by the cast votes alone and lets the skipped player vote later', () => {
    // Four abstentions must not outweigh one vote.
    const lynch = run(skipAll(voting(), 'host', 'b', 'c', 'd'), {
      type: 'VOTE',
      playerId: 'e',
      target: 'd',
    });
    expect(lynch.game.phase).toBe('NIGHT');
    expect(lynch.game.players.find((p) => p.id === 'd')?.isAlive).toBe(false);
    const nextVote = skipAll(run(lynch, skip(), skip(), skip()), 'host', 'b', 'c');
    expect(nextVote.game.phase).toBe('VOTING');
    expect(run(nextVote, { type: 'VOTE', playerId: 'b', target: 'c' }).votes).toEqual({ b: 'c' });
  });

  it('moves on without a lynching when every voter is skipped', () => {
    const state = skipAll(voting(), 'host', 'b', 'c', 'd', 'e');
    expect(state.game.phase).toBe('NIGHT');
    expect(state.game.players.every((p) => p.isAlive)).toBe(true);
  });

  it('drops the shot of a hunter with a lost phone', () => {
    const state = run(night(['WEREWOLF', 'HUNTER', 'VILLAGER', 'VILLAGER', 'VILLAGER']), {
      type: 'NIGHT_ACTION',
      playerId: 'host',
      action: { type: 'KILL', targetId: 'b' },
    });
    expect(state.game.phase).toBe('HUNTER_SHOT');
    expect(run(state, skip('c'))).toBe(state);
    const next = run(state, skip());
    expect(next.game.phase).toBe('DAY');
    expect(next.game.players.filter((p) => p.isAlive)).toHaveLength(4);
  });
});
