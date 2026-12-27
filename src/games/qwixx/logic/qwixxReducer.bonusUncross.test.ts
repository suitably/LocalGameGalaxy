import { describe, expect, it } from 'vitest';
import { INITIAL_STATE, createInitialSheet, qwixxReducer } from './qwixxReducer';
import type { QwixxGameState, RowColor } from './types';

const cross = (s: QwixxGameState, color: RowColor, n: number) =>
  qwixxReducer(s, { type: 'CROSS_NUMBER', color, number: n });

describe('qwixx bonus variant uncross (audit 3)', () => {
  it('uncrossing a partner cell whose partner cross never happened leaves the target row alone', () => {
    const sheet = createInitialSheet('P', 'bonus', 0);
    let s: QwixxGameState = {
      ...INITIAL_STATE,
      mySheet: {
        ...sheet,
        yellow: { ...sheet.yellow, crossed: [7, 8, 9, 10, 11, 12], isLocked: true },
      },
    };
    s = cross(s, 'red', 8); // partner_cross -> yellow, but yellow is locked: no partner cross
    expect(s.mySheet.yellow.crossed).toEqual([7, 8, 9, 10, 11, 12]);
    s = cross(s, 'red', 8); // uncross
    expect(s.mySheet.yellow.crossed).toEqual([7, 8, 9, 10, 11, 12]);
    expect(s.mySheet.yellow.isLocked).toBe(true);
  });

  it('uncrossing a partner cell removes its own partner cross, not a later manual cross', () => {
    let s: QwixxGameState = { ...INITIAL_STATE, mySheet: createInitialSheet('P', 'bonus', 0) };
    s = cross(s, 'red', 8); // partner cross yellow 2
    s = cross(s, 'yellow', 5); // manual cross
    s = cross(s, 'red', 8); // uncross
    expect(s.mySheet.yellow.crossed).toEqual([5]);
  });
});
