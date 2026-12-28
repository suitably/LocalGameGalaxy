import { expect, it } from 'vitest';
import { INITIAL_KNISTER_ROOM, knisterRoomReducer, type KnisterRoomAction } from './knisterRoom';

// The host skipped Ben while his move was on its way, and the next roll is on the table (#2269).
it('drops a sum placed for an earlier roll', () => {
  const actions: KnisterRoomAction[] = [
    { type: 'START', hostId: 'a', players: ['a', 'b'].map((id) => ({ id, name: id })) },
    { type: 'ROLL', die1: 1, die2: 2 },
    { type: 'PLACE', row: 0, col: 0, playerId: 'a', rollCount: 1 },
    { type: 'SKIP', playerId: 'b' },
    { type: 'ROLL', die1: 6, die2: 6 },
  ];
  const s = actions.reduce(knisterRoomReducer, INITIAL_KNISTER_ROOM);
  const place = { type: 'PLACE', row: 2, col: 2, playerId: 'b' } as const;
  expect(knisterRoomReducer(s, { ...place, rollCount: 1 })).toBe(s);
  const benAfter = (rollCount?: number) =>
    knisterRoomReducer(s, { ...place, rollCount }).players[1].grid[2][2];
  expect(benAfter(2)).toBe(12);
  expect(benAfter()).toBe(12); // an older app
});
