import { expect, it } from 'vitest';
import type { Role } from './types';
import { INITIAL_WEREWOLF_ROOM, werewolfRoomReducer } from './werewolfRoom';

/** The phase after the host tries to start a room game of five with `role` in it. */
function phaseWith(role: Role) {
  const players = ['host', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id }));
  const setup = werewolfRoomReducer(INITIAL_WEREWOLF_ROOM, {
    type: 'SETUP',
    hostId: 'host',
    players,
  });
  const roles: Role[] = ['WEREWOLF', role, 'VILLAGER', 'VILLAGER', 'VILLAGER'];
  return werewolfRoomReducer(setup, { type: 'START', roles, narrator: false }).game.phase;
}

it('does not deal the Little Girl: on phones there is nothing to peek at (#1644)', () => {
  expect(phaseWith('LITTLE_GIRL')).toBe('SETUP');
  expect(phaseWith('SEER')).toBe('ROLE_REVEAL');
});
