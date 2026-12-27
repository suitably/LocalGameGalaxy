import { expect, it } from 'vitest';
import type { Role } from './types';
import {
  INITIAL_WEREWOLF_ROOM,
  currentNightRole,
  werewolfRoomReducer,
  type WerewolfRoomAction,
  type WerewolfRoomState,
} from './werewolfRoom';

const run = (state: WerewolfRoomState, ...actions: WerewolfRoomAction[]) =>
  actions.reduce(werewolfRoomReducer, state);

/** The first night with these roles by seat (the engine shuffles them). */
function firstNight(roles: Role[]): WerewolfRoomState {
  const players = roles.map((_, i) => ({ id: `p${i}`, name: `P${i}` }));
  const { game, ...room } = run(
    INITIAL_WEREWOLF_ROOM,
    { type: 'SETUP', hostId: 'p0', players },
    { type: 'START', roles, narrator: false },
  );
  const seated = game.players.map((p, i) => ({ ...p, role: roles[i], powerState: {} }));
  return run(
    { ...room, game: { ...game, players: seated } },
    ...players.map(({ id }) => ({ type: 'SEEN' as const, playerId: id })),
  );
}

it('lets the guardian not protect the same player two nights in a row (#1641)', () => {
  const protect = (targetId: string): WerewolfRoomAction => ({
    type: 'NIGHT_ACTION',
    playerId: 'p1',
    action: { type: 'PROTECT', targetId },
  });
  const everyone = ['p0', 'p1', 'p2', 'p3', 'p4'];
  const second = run(
    firstNight(['WEREWOLF', 'GUARDIAN', 'VILLAGER', 'VILLAGER', 'VILLAGER']),
    protect('p2'),
    { type: 'NIGHT_SKIP', playerId: 'p0' },
    // More than half are ready: the vote starts
    ...everyone.slice(0, 3).map((playerId) => ({ type: 'READY' as const, playerId })),
    ...everyone.map((target) => ({ type: 'SKIP_PLAYER' as const, target })),
  );
  expect(second.game).toMatchObject({ phase: 'NIGHT', round: 2 });
  expect(run(second, protect('p2'))).toBe(second);
  expect(currentNightRole(run(second, protect('p1')))).toBe('WEREWOLF');
});
