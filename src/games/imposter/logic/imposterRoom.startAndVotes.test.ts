import { describe, it, expect } from 'vitest';
import { drawImposters, imposterRoomReducer, INITIAL_IMPOSTER_ROOM } from './imposterRoom';

const base = () =>
  imposterRoomReducer(INITIAL_IMPOSTER_ROOM, {
    type: 'SETUP',
    hostId: 'a',
    players: ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id })),
  });

describe('imposter audit', () => {
  it('LC-IM-1: START with duplicate imposter ids stores each imposter once', () => {
    const s = imposterRoomReducer(base(), {
      type: 'START',
      word: 'w',
      hint: 'h',
      imposterIds: ['b', 'b'],
      timerLength: 60,
    });
    expect(s.imposterIds).toEqual(['b']);
  });

  it('LC-IM-2: drawImposters with a NaN count still draws at least one imposter', () => {
    expect(drawImposters(['a', 'b', 'c', 'd'], NaN).length).toBeGreaterThanOrEqual(1);
  });

  it('#1175: with two imposters one vote decides the round, catching either one wins', () => {
    const voting = (['a', 'b', 'c', 'd'] as const).reduce(
      (state, playerId) => imposterRoomReducer(state, { type: 'SEEN', playerId }),
      imposterRoomReducer(base(), {
        type: 'START',
        word: 'w',
        hint: 'h',
        imposterIds: ['b', 'c'],
        timerLength: 60,
      }),
    );
    const open = imposterRoomReducer(imposterRoomReducer(voting, { type: 'DISCUSS', at: 0 }), {
      type: 'START_VOTE',
    });
    const kick = (target: string) =>
      ['a', 'b', 'c', 'd'].reduce(
        (state, playerId) =>
          imposterRoomReducer(state, {
            type: 'VOTE',
            playerId,
            target: playerId === target ? 'a' : target,
          }),
        open,
      );

    expect(kick('b')).toMatchObject({ phase: 'RESULT', kicked: 'b', winner: 'NORMAL' });
    expect(kick('c')).toMatchObject({ phase: 'RESULT', kicked: 'c', winner: 'NORMAL' });
    expect(kick('d')).toMatchObject({ phase: 'RESULT', kicked: 'd', winner: 'IMPOSTERS' });
  });
});
