import { describe, expect, it } from 'vitest';
import type { Role } from './types';
import {
  INITIAL_WEREWOLF_ROOM,
  werewolfRoomAllows,
  werewolfRoomReducer,
  type WerewolfRoomAction,
  type WerewolfRoomState,
} from './werewolfRoom';

const run = (state: WerewolfRoomState, ...actions: WerewolfRoomAction[]) =>
  actions.reduce(werewolfRoomReducer, state);
const players = ['host', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id.toUpperCase() }));

/** A started game with these roles by seat. */
function started(roles: Role[]): WerewolfRoomState {
  const s = run(
    INITIAL_WEREWOLF_ROOM,
    { type: 'SETUP', hostId: 'host', players },
    { type: 'START', roles, narrator: false },
  );
  const seated = s.game.players.map((p, i) => ({ ...p, role: roles[i], powerState: {} }));
  return { ...s, game: { ...s.game, players: seated } };
}

const seeAll = (state: WerewolfRoomState) =>
  run(state, ...players.map((p) => ({ type: 'SEEN' as const, playerId: p.id })));

describe('werewolf room with an away player', () => {
  const ROLES: Role[] = ['WEREWOLF', 'VILLAGER', 'VILLAGER', 'VILLAGER', 'HUNTER'];
  const skip = (playerId: string) => ({ type: 'SKIP', playerId }) as const;

  it('is skipped only on the host word', () => {
    const s = started(ROLES);
    expect(werewolfRoomAllows(s, skip('c'), 'b', 'host')).toBe(false);
    expect(werewolfRoomAllows(s, skip('c'), 'host', 'host')).toBe(true);
  });

  it('does not wait for their role card, ready tap or vote', () => {
    const others = ['host', 'b', 'd', 'e'];
    const night = run(
      started(ROLES),
      ...others.map((playerId) => ({ type: 'SEEN', playerId }) as const),
      skip('c'),
    );
    expect(night.game.phase).toBe('NIGHT');

    let day = seeAll(started(ROLES));
    day = { ...day, game: { ...day.game, phase: 'DAY' } };
    const vote = run(
      day,
      ...others.map((playerId) => ({ type: 'READY', playerId }) as const),
      skip('c'),
    );
    expect(vote.game.phase).toBe('VOTING');
    const tallied = run(
      vote,
      ...others.map(
        (playerId) => ({ type: 'VOTE', playerId, target: playerId === 'd' ? 'b' : 'd' }) as const,
      ),
      skip('c'),
    );
    expect(tallied.game.phase).not.toBe('VOTING');
  });

  it('lets the dead hunter go without a shot', () => {
    let s = seeAll(started(ROLES));
    s = {
      ...s,
      game: {
        ...s.game,
        phase: 'HUNTER_SHOT',
        pendingHunterIds: ['e'],
      } as WerewolfRoomState['game'],
    };
    const after = run(s, skip('e'));
    expect(after.game.phase).not.toBe('HUNTER_SHOT');
    expect(after.game.players.filter((p) => p.isAlive)).toHaveLength(
      s.game.players.filter((p) => p.isAlive).length,
    );
  });
});
