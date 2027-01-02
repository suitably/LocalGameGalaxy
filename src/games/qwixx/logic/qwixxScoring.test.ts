import { describe, expect, it } from 'vitest';
import { createInitialSheet } from './qwixxSheet';
import {
  calculateRowScore,
  calculateTotalScore,
  getLockNumbers,
  getRowCrossCount,
  getRowNumbersForSheet,
  hasLockBonus,
  minLockCrosses,
} from './qwixxScoring';
import { getSheetRows } from './sheetDefinitions';
import type { PlayerSheet } from './types';

const classicRows = getSheetRows('classic');
const red = classicRows.find((r) => r.id === 'red')!;

describe('calculateRowScore', () => {
  it('is the triangular number of crosses', () => {
    expect(calculateRowScore(0)).toBe(0);
    expect(calculateRowScore(1)).toBe(1);
    expect(calculateRowScore(4)).toBe(10);
    expect(calculateRowScore(12)).toBe(78);
  });
  it('treats negative counts as zero', () => {
    expect(calculateRowScore(-3)).toBe(0);
  });
});

describe('getRowNumbersForSheet', () => {
  it('lists red ascending and green descending in classic', () => {
    const sheet = createInitialSheet();
    expect(getRowNumbersForSheet(sheet, 'red')).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(getRowNumbersForSheet(sheet, 'green')[0]).toBe(12);
  });
  it('returns an empty list for an unknown row', () => {
    expect(getRowNumbersForSheet(createInitialSheet(), 'nope')).toEqual([]);
  });
  it('finds bonus rows of big_points', () => {
    const sheet = createInitialSheet('P', 'big_points');
    expect(getRowNumbersForSheet(sheet, 'bonus_red_yellow').length).toBeGreaterThan(0);
  });
});

describe('lock helpers', () => {
  it('uses lockNumber unless lockNumbers is given', () => {
    expect(getLockNumbers({ ...red, lockNumbers: undefined })).toEqual([red.lockNumber]);
    expect(getLockNumbers({ ...red, lockNumbers: [3, 2] })).toEqual([3, 2]);
  });
  it('needs 6 crosses in longo and 5 otherwise', () => {
    expect(minLockCrosses('longo')).toBe(6);
    expect(minLockCrosses('classic')).toBe(5);
    expect(minLockCrosses()).toBe(5);
  });
  it('grants the lock bonus only for a self-closed row with enough crosses', () => {
    const closed = { crossed: [2, 3, 4, 5, 12], isLocked: true };
    expect(hasLockBonus(red, closed)).toBe(true);
    expect(hasLockBonus(red, { ...closed, isLocked: false })).toBe(false);
    // locked by another player: lock number not crossed
    expect(hasLockBonus(red, { crossed: [2, 3, 4, 5, 6], isLocked: true })).toBe(false);
    // too few crosses
    expect(hasLockBonus(red, { crossed: [2, 3, 12], isLocked: true })).toBe(false);
  });
});

describe('getRowCrossCount', () => {
  it('adds sub-crosses', () => {
    expect(getRowCrossCount(red, { crossed: [2, 3], isLocked: false, subCrossed: [3] })).toBe(3);
  });
  it('counts double cells twice in double_numbers only', () => {
    const rows = getSheetRows('double_numbers');
    const row = rows[0];
    const dbl = row.cells.find((c) => c.isDouble)!;
    const state = { crossed: [dbl.number], isLocked: false };
    expect(getRowCrossCount(row, state, 'double_numbers')).toBe(2);
    expect(getRowCrossCount(row, state, 'classic')).toBe(1);
  });
});

describe('calculateTotalScore', () => {
  it('scores an empty sheet as zero', () => {
    expect(calculateTotalScore(createInitialSheet()).total).toBe(0);
  });
  it('sums row scores and subtracts 5 per miss', () => {
    const sheet: PlayerSheet = {
      ...createInitialSheet(),
      red: { crossed: [2, 3, 4], isLocked: false },
      blue: { crossed: [12, 11], isLocked: false },
      misses: 2,
    };
    const s = calculateTotalScore(sheet);
    expect(s.red).toBe(6);
    expect(s.blue).toBe(3);
    expect(s.missesPenalty).toBe(10);
    expect(s.total).toBe(6 + 3 - 10);
  });
  it('adds all four rows, each with its own number of crosses', () => {
    const sheet: PlayerSheet = {
      ...createInitialSheet(),
      red: { crossed: [2, 3], isLocked: false },
      yellow: { crossed: [2, 3, 4], isLocked: false },
      green: { crossed: [12, 11, 10, 9], isLocked: false },
      blue: { crossed: [12, 11, 10, 9, 8], isLocked: false },
      misses: 3,
    };
    expect(calculateTotalScore(sheet)).toMatchObject({
      red: 3,
      yellow: 6,
      green: 10,
      blue: 15,
      missesPenalty: 15,
      total: 19,
    });
  });
  it('adds the lock bonus cross for a self-closed row', () => {
    const sheet: PlayerSheet = {
      ...createInitialSheet(),
      red: { crossed: [2, 3, 4, 5, 12], isLocked: true },
    };
    // 5 crosses + 1 lock bonus = 6 -> 21
    expect(calculateTotalScore(sheet).red).toBe(21);
  });
  it('gives no bonus to a row locked by someone else', () => {
    const sheet: PlayerSheet = {
      ...createInitialSheet(),
      red: { crossed: [2, 3, 4, 5, 6], isLocked: true },
    };
    expect(calculateTotalScore(sheet).red).toBe(15);
  });
  it('counts big_points bonus crosses for both linked colors', () => {
    const sheet = createInitialSheet('P', 'big_points');
    sheet.bonusRows!.bonus_red_yellow = { crossed: [2, 3], isLocked: false };
    const s = calculateTotalScore(sheet);
    expect(s.red).toBe(3);
    expect(s.yellow).toBe(3);
    expect(s.green).toBe(0);
    expect(s.bonusRedYellow).toBe(2);
    expect(s.bonusGreenBlue).toBeUndefined();
  });
  it('counts both big_points bonus rows, each for its own two colors', () => {
    const sheet = createInitialSheet('P', 'big_points');
    sheet.red = { crossed: [2, 3], isLocked: false };
    sheet.yellow = { crossed: [2], isLocked: false };
    sheet.green = { crossed: [12, 11, 10], isLocked: false };
    sheet.blue = { crossed: [12, 11, 10, 9], isLocked: false };
    sheet.bonusRows!.bonus_red_yellow = { crossed: [2], isLocked: false };
    sheet.bonusRows!.bonus_green_blue = { crossed: [12, 11], isLocked: false };
    sheet.misses = 1;
    // Crosses with the bonus rows: red 3, yellow 2, green 5, blue 6
    expect(calculateTotalScore(sheet)).toMatchObject({
      red: 6,
      yellow: 3,
      green: 15,
      blue: 21,
      bonusRedYellow: 1,
      bonusGreenBlue: 2,
      missesPenalty: 5,
      total: 40,
    });
  });
  it('scores stairs as a fifth category in connected_stairs', () => {
    const sheet = createInitialSheet('P', 'connected_stairs');
    const stairCells = getSheetRows('connected_stairs').flatMap((r) =>
      r.cells.filter((c) => c.isStair).map((c) => ({ row: r.defaultColor, n: c.number })),
    );
    expect(stairCells.length).toBeGreaterThan(1);
    const first = stairCells[0];
    sheet[first.row] = { crossed: [first.n], isLocked: false };
    const s = calculateTotalScore(sheet);
    expect(s.stairsBonus).toBe(1);
    expect(calculateTotalScore(createInitialSheet()).stairsBonus).toBeUndefined();
  });
  describe('on the multi-colour sheet (gemixxt_a)', () => {
    it.each([0, 1])(
      'scores each row on its own, whatever its cell colours (block %i)',
      (preset) => {
        const sheet = createInitialSheet('P', 'gemixxt_a', preset);
        sheet.red = { crossed: [2, 3, 4, 5, 6, 7, 8], isLocked: false };
        sheet.blue = { crossed: [12, 9], isLocked: false };
        // 7 crosses in row 1 -> 28, 2 crosses in row 4 -> 3
        expect(calculateTotalScore(sheet)).toMatchObject({
          red: 28,
          yellow: 0,
          green: 0,
          blue: 3,
          total: 31,
        });
      },
    );
    it('adds the lock bonus to the closed row, not to the row named like the lock colour', () => {
      const sheet = createInitialSheet('P', 'gemixxt_a');
      sheet.red = { crossed: [2, 3, 4, 5, 6, 12], isLocked: true };
      // 6 crosses + 1 lock bonus = 7 -> 28; the lock of row 1 is blue
      expect(calculateTotalScore(sheet)).toMatchObject({ red: 28, blue: 0, total: 28 });
    });
  });
});
