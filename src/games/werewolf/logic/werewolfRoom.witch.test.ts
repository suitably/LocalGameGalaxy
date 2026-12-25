import { expect, it } from 'vitest';
import type { Role } from './types';
import {
  INITIAL_WEREWOLF_ROOM,
  currentNightRole,
  werewolfRoomReducer,
  type WerewolfRoomAction,
  type WerewolfRoomState,
} from './werewolfRoom';
import { werewolfRoomView } from './werewolfRoomView';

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
  const seated = game.players.map((p, i) => ({
    ...p,
    role: roles[i],
    powerState: roles[i] === 'WITCH' ? { hasHealPotion: true, hasKillPotion: true } : {},
  }));
  return run(
    { ...room, game: { ...game, players: seated } },
    ...players.map(({ id }) => ({ type: 'SEEN' as const, playerId: id })),
  );
}

it('lets the witch use both potions in one night, but not heal her own poison (#1634)', () => {
  const move = (type: 'HEAL' | 'KILL', targetId: string): WerewolfRoomAction => ({
    type: 'NIGHT_ACTION',
    playerId: 'p1',
    action: { type, targetId },
  });
  const night = run(
    firstNight(['WEREWOLF', 'WITCH', 'VILLAGER', 'VILLAGER', 'VILLAGER']),
    { type: 'NIGHT_ACTION', playerId: 'p0', action: { type: 'KILL', targetId: 'p3' } },
    move('KILL', 'p2'),
  );
  expect(currentNightRole(night)).toBe('WITCH');
  expect(run(night, move('HEAL', 'p2'))).toBe(night);
  const day = run(night, move('HEAL', 'p3'));
  expect(day.game.phase).toBe('DAY');
  expect(werewolfRoomView(day, null).victims).toEqual(['p2']);
});
