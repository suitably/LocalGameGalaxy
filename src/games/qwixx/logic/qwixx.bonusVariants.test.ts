import { describe, it, expect } from 'vitest';
import {
  INITIAL_STATE,
  createInitialSheet,
  qwixxReducer,
  calculateTotalScore,
} from './qwixxReducer';
import type { QwixxAction, QwixxGameState, QwixxSheetType, RowColor } from './types';

const stateFor = (t: QwixxSheetType): QwixxGameState => ({
  ...INITIAL_STATE,
  mySheet: createInitialSheet('P', t, 0),
});
const run = (s: QwixxGameState, ...a: QwixxAction[]) => a.reduce(qwixxReducer, s);
const cross = (s: QwixxGameState, color: RowColor, n: number) =>
  qwixxReducer(s, { type: 'CROSS_NUMBER', color, number: n });

describe('qwixx audit', () => {
  it('LA-Q1: bonus variant: cross, uncross, re-cross a shield cell grants only one shield', () => {
    let s = stateFor('bonus');
    s = cross(s, 'yellow', 9); // shield cell
    expect(s.mySheet.shields).toBe(1);
    s = cross(s, 'yellow', 9); // uncross
    s = cross(s, 'yellow', 9); // cross again
    expect(s.mySheet.shields ?? 0).toBeLessThanOrEqual(1);
  });

  it('LA-Q2: bonus variant: uncrossing a shield cell takes its shield back', () => {
    let s = stateFor('bonus');
    s = cross(s, 'yellow', 9);
    s = cross(s, 'yellow', 9); // uncross
    expect(s.mySheet.yellow.crossed).toEqual([]);
    expect(s.mySheet.shields ?? 0).toBe(0);
  });

  it('LA-Q2b: bonus variant: cross, uncross, re-cross a partner cell gives only one partner cross', () => {
    let s = stateFor('bonus');
    s = cross(s, 'red', 8); // partner_cross -> yellow 2
    expect(s.mySheet.yellow.crossed).toEqual([2]);
    s = cross(s, 'red', 8); // uncross
    s = cross(s, 'red', 8); // cross again
    expect(s.mySheet.yellow.crossed.length).toBeLessThanOrEqual(1);
  });

  it('LA-Q3: big points: uncrossing the only supporting cell leaves no orphan bonus cross', () => {
    let s = stateFor('big_points');
    s = cross(s, 'red', 5);
    s = run(s, {
      type: 'CROSS_NUMBER',
      color: 'red',
      number: 5,
      isBonusRow: true,
      rowId: 'bonus_red_yellow',
    });
    expect(s.mySheet.bonusRows?.bonus_red_yellow.crossed).toEqual([5]);
    s = cross(s, 'red', 5); // uncross supporting cell
    const bonusCrossed = s.mySheet.bonusRows?.bonus_red_yellow.crossed ?? [];
    // Either the uncross is refused or the unsupported bonus cross is removed.
    const supported = s.mySheet.red.crossed.includes(5) || s.mySheet.yellow.crossed.includes(5);
    expect(bonusCrossed.length === 0 || supported).toBe(true);
    expect(calculateTotalScore(s.mySheet).total).toBeGreaterThanOrEqual(0);
  });
});
