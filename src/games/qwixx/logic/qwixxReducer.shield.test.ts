import { describe, expect, it } from 'vitest';
import { createInitialSheet, INITIAL_STATE, qwixxReducer } from './qwixxReducer';
import { getSheetRows } from './sheetDefinitions';
import type { QwixxAction, QwixxGameState } from './types';

// A used shield does not come back by uncrossing and re-crossing its cell (#1679).

const bonus: QwixxGameState = { ...INITIAL_STATE, mySheet: createInitialSheet('P', 'bonus', 0) };
const play = (s: QwixxGameState, ...actions: QwixxAction[]) => actions.reduce(qwixxReducer, s);
const MISS: QwixxAction = { type: 'ADD_MISS' };

const taps = getSheetRows('bonus', 0).flatMap((row) =>
  row.cells
    .filter((c) => c.bonusEffect?.type === 'shield')
    .map((c): QwixxAction => ({
      type: 'CROSS_NUMBER',
      color: row.defaultColor,
      number: c.number,
    })),
);

describe('Qwixx bonus sheet: shields', () => {
  it('gives no second shield for the same cell', () => {
    const [cell] = taps;
    const used = play(bonus, cell, MISS);
    expect(used.mySheet).toMatchObject({ shields: 0, misses: 0 });
    const again = play(used, cell, cell);
    expect(again.mySheet.shields).toBe(0);
    expect(play(again, cell, cell, MISS).mySheet).toMatchObject({ shields: 0, misses: 1 });
  });

  it('gives an unused shield back after a mistaken uncross', () => {
    const [cell] = taps;
    expect(play(bonus, cell, cell).mySheet.shields).toBe(0);
    expect(play(bonus, cell, cell, cell).mySheet.shields).toBe(1);
  });

  it('keeps one shield when one of two was used and both cells are tapped again', () => {
    expect(taps.length).toBeGreaterThan(1);
    const [a, b] = taps;
    const s = play(bonus, a, b, MISS);
    expect(s.mySheet.shields).toBe(1);
    expect(play(s, a, b, a, b).mySheet.shields).toBe(1);
  });
});
