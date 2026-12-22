import { describe, it, expect } from 'vitest';
import { computeHighlightedNumbers, getRemovedDieColors } from './diceHighlight';
import type { PlayerSheet, QwixxSheetType, RowColor } from './types';

const makeSheet = (sheetType: QwixxSheetType, locked: RowColor[]): PlayerSheet => {
  const row = (color: RowColor) => ({ crossed: [], isLocked: locked.includes(color) });
  return {
    id: 'p1',
    name: 'P1',
    sheetType,
    presetIndex: 0,
    red: row('red'),
    yellow: row('yellow'),
    green: row('green'),
    blue: row('blue'),
    misses: 0,
  };
};

describe('getRemovedDieColors', () => {
  it('removes no die while no row is locked', () => {
    expect(getRemovedDieColors(makeSheet('classic', []))).toEqual([]);
  });

  it('removes the die of the locked row on the classic sheet', () => {
    expect(getRemovedDieColors(makeSheet('classic', ['green'])).sort()).toEqual(['green']);
    expect(getRemovedDieColors(makeSheet('classic', ['red', 'blue'])).sort()).toEqual([
      'blue',
      'red',
    ]);
  });

  it("uses the row's lock color on Gemixxt sheets", () => {
    // Gemixxt A, block 1: the first (red) row ends with a blue lock.
    expect(getRemovedDieColors(makeSheet('gemixxt_a', ['red']))).toEqual(['blue']);
  });
});

describe('computeHighlightedNumbers', () => {
  const dice = { white1: 6, white2: 6, red: 6, yellow: 1, green: 1, blue: 1 };

  it('does not highlight a lock number before five crosses', () => {
    const sheet = makeSheet('classic', []);
    sheet.red = { crossed: [2, 3, 4, 5], isLocked: false };
    expect(computeHighlightedNumbers('white1', dice, sheet).red).toBeUndefined();
    expect(computeHighlightedNumbers('red', dice, sheet).red).toBeUndefined();
    sheet.red = { crossed: [2, 3, 4, 5, 6], isLocked: false };
    expect(computeHighlightedNumbers('white1', dice, sheet).red).toEqual([12]);
  });
});
