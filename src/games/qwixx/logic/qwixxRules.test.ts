import { describe, expect, it } from 'vitest';
import { canCrossBigPointsBonus, canCrossNumber, canLockRow, canUncrossNumber } from './qwixxRules';
import { createInitialSheet } from './qwixxSheet';
import { getSheetRows } from './sheetDefinitions';

const ASC = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const red = getSheetRows('classic').find((r) => r.id === 'red')!;

describe('canCrossNumber', () => {
  it('allows any number on an empty row', () => {
    expect(canCrossNumber(ASC, [], 7)).toBe(true);
  });
  it('rejects numbers not in the row or already crossed', () => {
    expect(canCrossNumber(ASC, [], 13)).toBe(false);
    expect(canCrossNumber(ASC, [5], 5)).toBe(false);
  });
  it('only allows moving right of the last cross', () => {
    expect(canCrossNumber(ASC, [5], 4)).toBe(false);
    expect(canCrossNumber(ASC, [5], 6)).toBe(true);
    expect(canCrossNumber(ASC, [5], 12)).toBe(true);
  });
  it('respects descending rows', () => {
    const desc = [...ASC].reverse();
    expect(canCrossNumber(desc, [10], 11)).toBe(false);
    expect(canCrossNumber(desc, [10], 9)).toBe(true);
  });
});

describe('canUncrossNumber', () => {
  it('only the last cross can be undone', () => {
    expect(canUncrossNumber([3, 5], 5)).toBe(true);
    expect(canUncrossNumber([3, 5], 3)).toBe(false);
    expect(canUncrossNumber([], 3)).toBe(false);
  });
});

describe('canLockRow', () => {
  it('requires the lock number', () => {
    expect(canLockRow(red, { crossed: [2, 3, 4, 5], isLocked: false }, 11)).toBe(false);
  });
  it('needs four earlier crosses plus the lock cross itself', () => {
    expect(canLockRow(red, { crossed: [2, 3, 4, 5], isLocked: false }, 12)).toBe(true);
    expect(canLockRow(red, { crossed: [2, 3, 4], isLocked: false }, 12)).toBe(false);
  });
  it('needs one more cross in longo', () => {
    const longoRow = { ...red, lockNumbers: [12] };
    const four = { crossed: [2, 3, 4, 5], isLocked: false };
    expect(canLockRow(longoRow, four, 12, 'longo')).toBe(false);
    expect(canLockRow(longoRow, { crossed: [2, 3, 4, 5, 6], isLocked: false }, 12, 'longo')).toBe(
      true,
    );
  });
});

describe('canCrossBigPointsBonus', () => {
  const sheet = createInitialSheet('P', 'big_points');
  it('rejects unknown bonus rows', () => {
    expect(canCrossBigPointsBonus(sheet, 'bonus_x', 5)).toBe(false);
    expect(canCrossBigPointsBonus(createInitialSheet(), 'bonus_red_yellow', 5)).toBe(false);
  });
  it('needs a cross in the same column of an adjacent row', () => {
    expect(canCrossBigPointsBonus(sheet, 'bonus_red_yellow', 5)).toBe(false);
    const withRed = { ...sheet, red: { crossed: [5], isLocked: false } };
    expect(canCrossBigPointsBonus(withRed, 'bonus_red_yellow', 5)).toBe(true);
    // green/blue bonus is not satisfied by red
    expect(canCrossBigPointsBonus(withRed, 'bonus_green_blue', 5)).toBe(false);
  });
});
