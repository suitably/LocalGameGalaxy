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
});
