import { describe, expect, it } from 'vitest';
import { createInitialSheet, INITIAL_DICE, INITIAL_STATE } from './qwixxSheet';
import { LONGO_PRESET_LUCKY_NUMBERS } from './sheetDefinitions';

describe('createInitialSheet', () => {
  it('starts empty with unique ids', () => {
    const a = createInitialSheet('Ann');
    const b = createInitialSheet('Ann');
    expect(a.name).toBe('Ann');
    expect(a.id).not.toBe(b.id);
    for (const c of ['red', 'yellow', 'green', 'blue'] as const) {
      expect(a[c]).toEqual({ crossed: [], isLocked: false, subCrossed: [] });
    }
    expect(a.misses).toBe(0);
    expect(a.bonusRows).toBeUndefined();
    expect(a.luckyNumbers).toBeUndefined();
  });
  it('creates bonus rows for big_points', () => {
    const s = createInitialSheet('P', 'big_points');
    expect(Object.keys(s.bonusRows ?? {}).sort()).toEqual(['bonus_green_blue', 'bonus_red_yellow']);
  });
  it('sets lucky numbers from the longo preset', () => {
    const s = createInitialSheet('P', 'longo', 1);
    expect(s.luckyNumbers).toEqual(LONGO_PRESET_LUCKY_NUMBERS[1]);
  });
  it('generates rows for random_mix unless given', () => {
    expect(createInitialSheet('P', 'random_mix').customRows?.length).toBe(4);
    const custom = createInitialSheet('P', 'random_mix').customRows!;
    expect(createInitialSheet('P', 'random_mix', 0, custom).customRows).toBe(custom);
  });
});

describe('initial state', () => {
  it('has all dice at 1 and is not rolling', () => {
    expect(Object.values(INITIAL_DICE).every((v) => v === 1)).toBe(true);
    expect(INITIAL_STATE.isRolling).toBe(false);
  });
});
