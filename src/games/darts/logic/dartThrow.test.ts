import { describe, expect, it } from 'vitest';
import { makeThrow, throwLabel } from './dartThrow';
import { parseDartsState } from './dartsStorage';

const names = { bull: 'Bull', bullseye: 'Bullseye' };

describe('makeThrow', () => {
  it('records the bullseye as double 25', () => {
    expect(makeThrow(25, 2)).toEqual({ value: 25, multiplier: 2, score: 50 });
    expect(throwLabel(makeThrow(25, 2), names)).toBe('Bullseye');
    expect(throwLabel(makeThrow(25, 1), names)).toBe('Bull');
  });
  it('has no triple bull and no multiplied miss', () => {
    expect(makeThrow(25, 3)).toEqual({ value: 25, multiplier: 1, score: 25 });
    expect(makeThrow(0, 3)).toEqual({ value: 0, multiplier: 1, score: 0 });
  });
  it('multiplies the numbers', () => {
    expect(makeThrow(20, 3).score).toBe(60);
    expect(throwLabel(makeThrow(20, 3), names)).toBe('T20');
    expect(throwLabel(makeThrow(7, 2), names)).toBe('D7');
  });
});

describe('a game saved with the bullseye as value 50', () => {
  it('is read as double 25, also inside finished turns', () => {
    const old = { value: 50, multiplier: 2, score: 50 };
    const state = parseDartsState({
      settings: {},
      players: [{ id: '1', name: 'Ada' }],
      turns: [{ playerId: '1', throws: [old], scoreBefore: 501, scoreAfter: 451, busted: false }],
      currentTurnThrows: [old],
    });
    expect(state?.turns[0].throws).toEqual([makeThrow(25, 2)]);
    expect(state?.currentTurnThrows).toEqual([makeThrow(25, 2)]);
  });
});
