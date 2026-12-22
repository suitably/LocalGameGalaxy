import { describe, it, expect } from 'vitest';
import {
  calculateTotalScore,
  createInitialSheet,
  INITIAL_STATE,
  qwixxReducer,
} from './qwixxReducer';
import type { QwixxAction, QwixxGameState, QwixxSheetType, RowColor } from './types';

// Bonus sheet effects and lock numbers; expected values come from docs/tech/qwixx-sheet-rules.md.

const stateFor = (sheetType: QwixxSheetType, presetIndex = 0): QwixxGameState => ({
  ...INITIAL_STATE,
  mySheet: createInitialSheet('P', sheetType, presetIndex),
});

const run = (state: QwixxGameState, ...actions: QwixxAction[]) =>
  actions.reduce(qwixxReducer, state);

const cross = (state: QwixxGameState, color: RowColor, numbers: number[]) =>
  run(state, ...numbers.map((number): QwixxAction => ({ type: 'CROSS_NUMBER', color, number })));

describe('Bonus sheet effects', () => {
  it('self_cross crosses the next eligible number in the same row (red 4)', () => {
    const s = cross(stateFor('bonus'), 'red', [4]);
    expect(s.mySheet.red.crossed).toEqual([4, 5]);
  });

  it('partner_cross crosses the first eligible number in the partner row (red 8 -> yellow)', () => {
    const s = cross(stateFor('bonus'), 'red', [8]);
    expect(s.mySheet.yellow.crossed).toEqual([2]);
  });

  it('partner_cross is skipped when the target row is locked', () => {
    const base = run(stateFor('bonus'), { type: 'LOCK_ROW', color: 'yellow' });
    expect(cross(base, 'red', [8]).mySheet.yellow.crossed).toEqual([]);
  });

  it('shield gives protection that absorbs one miss', () => {
    let s = cross(stateFor('bonus'), 'yellow', [9]);
    expect(s.mySheet.shields).toBe(1);
    s = run(s, { type: 'ADD_MISS' });
    expect(s.mySheet.misses).toBe(0);
    expect(s.mySheet.shields).toBe(0);
    s = run(s, { type: 'ADD_MISS' });
    expect(s.mySheet.misses).toBe(1);
  });
});

describe('blocked lock numbers', () => {
  it('partner_cross does not hit a blocked lock number', () => {
    const state = stateFor('bonus');
    const s = {
      ...state,
      mySheet: { ...state.mySheet, yellow: { crossed: [11], isLocked: false } },
    };
    expect(cross(s, 'red', [8]).mySheet.yellow.crossed).toEqual([11]);
  });

  it('keeps a sub box that the crossed lock number depends on', () => {
    // 2, 3, 4 and the sub box on 4 plus 5 = 5 crosses before 12
    let s = cross(stateFor('double_sub'), 'red', [2, 3, 4, 4, 5, 12]);
    expect(s.mySheet.red.isLocked).toBe(true);
    s = run(s, { type: 'UNLOCK_ROW', color: 'red' });
    expect(run(s, { type: 'CROSS_SUB_BOX', color: 'red', number: 4 })).toBe(s);
    expect(cross(s, 'red', [4])).toBe(s);
    s = cross(s, 'red', [12, 12]); // the lock number itself can still be taken back
    expect(s.mySheet.red.crossed).toEqual([2, 3, 4, 5]);
    expect(cross(s, 'red', [4]).mySheet.red.subCrossed).toEqual([]);
  });

  it('refuses a partner revert that would leave a lock with too few crosses', () => {
    let s = cross(stateFor('bonus'), 'red', [8]); // partner adds yellow 2
    s = cross(s, 'yellow', [4, 5, 6, 7, 12]);
    expect(s.mySheet.yellow.isLocked).toBe(true);
    expect(cross(s, 'red', [8])).toBe(s);
    s = run(s, { type: 'UNLOCK_ROW', color: 'yellow' });
    s = cross(s, 'yellow', [12]);
    expect(cross(s, 'red', [8]).mySheet.yellow.crossed).toEqual([4, 5, 6, 7]);
  });

  it('keeps a saved lock made under the old rule, with its bonus', () => {
    const sheet = createInitialSheet();
    const old = { ...sheet, red: { crossed: [2, 3, 4, 5, 12], isLocked: true } };
    const s = run(INITIAL_STATE, { type: 'LOAD_SHEET', sheet: old });
    expect(calculateTotalScore(s.mySheet).red).toBe(21);
  });
});
