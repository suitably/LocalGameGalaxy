import { describe, expect, it } from 'vitest';
import { canScoreKniffelBonus, LOWER_ROWS, UPPER_ROWS, type BonusClickInput } from './kniffelRows';

const base: BonusClickInput = {
  disabled: false,
  isActivePlayer: true,
  kniffelScore: 50,
  showDice: false,
  rollCount: 0,
  possibleBonus: 0,
};

describe('row definitions', () => {
  it('upper rows map to die faces 1..6', () => {
    expect(UPPER_ROWS.map((r) => r.dieFace)).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it('has 13 distinct categories in total', () => {
    const cats = [...UPPER_ROWS, ...LOWER_ROWS].map((r) => r.category);
    expect(new Set(cats).size).toBe(13);
  });
});

describe('canScoreKniffelBonus', () => {
  it('allows manual scoring when dice are hidden', () => {
    expect(canScoreKniffelBonus(base)).toBe(true);
  });
  it('requires an active, enabled player', () => {
    expect(canScoreKniffelBonus({ ...base, disabled: true })).toBe(false);
    expect(canScoreKniffelBonus({ ...base, isActivePlayer: false })).toBe(false);
  });
  it('requires a Kniffel scored with 50 (not 0 or empty)', () => {
    expect(canScoreKniffelBonus({ ...base, kniffelScore: null })).toBe(false);
    expect(canScoreKniffelBonus({ ...base, kniffelScore: 0 })).toBe(false);
  });
  it('with dice shown needs a roll that matches', () => {
    const shown = { ...base, showDice: true };
    expect(canScoreKniffelBonus(shown)).toBe(false);
    expect(canScoreKniffelBonus({ ...shown, rollCount: 1 })).toBe(false);
    expect(canScoreKniffelBonus({ ...shown, rollCount: 1, possibleBonus: 100 })).toBe(true);
    expect(canScoreKniffelBonus({ ...shown, rollCount: 0, possibleBonus: 100 })).toBe(false);
  });
});
