import { expect, it } from 'vitest';
import {
  INITIAL_QWIXX_ROOM,
  qwixxRoomReducer,
  type QwixxRoomAction,
  type QwixxRoomState,
} from './qwixxRoom';
import { INITIAL_DICE } from './qwixxReducer';

// The host skipped Ben while his "done" was on its way, and the next roll is on the table (#2269).

const run = (s: QwixxRoomState, ...actions: QwixxRoomAction[]) =>
  actions.reduce(qwixxRoomReducer, s);
const ROLL: QwixxRoomAction = { type: 'ROLL', dice: INITIAL_DICE };
const done = (playerId: string, rollNo?: number): QwixxRoomAction => ({
  type: 'DONE',
  playerId,
  rollNo,
});
const first = run(
  INITIAL_QWIXX_ROOM,
  {
    type: 'START',
    hostId: 'a',
    gameId: 'g1',
    players: ['a', 'b'].map((id) => ({ id, name: id })),
  },
  ROLL,
);

it('drops a "done" for an earlier roll', () => {
  const next = run(first, done('a', first.rollNo), { type: 'SKIP', playerId: 'b' }, ROLL);
  expect(run(next, done('b', first.rollNo))).toBe(next);
  expect(run(next, done('b', next.rollNo)).done).toEqual(['b']);
  expect(run(next, done('b')).done).toEqual(['b']); // an older app
});

it('drops a "done" of the game before', () => {
  const next = run(first, { type: 'NEW_GAME', gameId: 'g2' }, ROLL);
  expect(run(next, done('b', first.rollNo))).toBe(next);
});
