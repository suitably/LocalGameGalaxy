import { describe, expect, it } from 'vitest';
import { canPass, canRenewMiddle, livesAfterLoss, rulesOf } from './schwimmenRules';
import type { SchwimmenState } from './schwimmen';

const state = (over: Partial<SchwimmenState> = {}): SchwimmenState =>
  ({
    lives: [3, 3],
    dealer: 0,
    phase: 'play',
    hands: [[], []],
    extra: [],
    middle: ['S7', 'H8', 'D9'],
    stock: ['C10', 'CJ', 'CQ'],
    turn: 0,
    knocker: null,
    passes: 0,
    result: null,
    rules: { passOnce: false, firstSwims: false, newMiddle: true },
    ...over,
  }) as unknown as SchwimmenState;

describe('rulesOf', () => {
  it('only newMiddle is on by default', () => {
    expect(rulesOf()).toEqual({ passOnce: false, firstSwims: false, newMiddle: true });
    expect(rulesOf({ passOnce: true, newMiddle: false })).toEqual({
      passOnce: true,
      firstSwims: false,
      newMiddle: false,
    });
  });
});

describe('canRenewMiddle', () => {
  it('is allowed when 7, 8 and 9 lie in the middle', () => {
    expect(canRenewMiddle(state())).toBe(true);
  });
  it('needs all three low ranks', () => {
    expect(canRenewMiddle(state({ middle: ['S7', 'H8', 'D10'] }))).toBe(false);
  });
  it('is off without the rule, once renewed, or outside play', () => {
    expect(canRenewMiddle(state({ rules: undefined }))).toBe(false);
    expect(canRenewMiddle(state({ renewed: true }))).toBe(false);
    expect(canRenewMiddle(state({ phase: 'roundEnd' }))).toBe(false);
  });
  it('needs at least three cards in the stock', () => {
    expect(canRenewMiddle(state({ stock: ['C10', 'CJ'] }))).toBe(false);
  });
});

describe('canPass', () => {
  it('always allows passing without passOnce', () => {
    expect(canPass(state({ passed: [true, false] }), 0)).toBe(true);
  });
  it('blocks a second pass with passOnce', () => {
    const s = state({
      rules: { passOnce: true, firstSwims: false },
      passed: [true, false],
    });
    expect(canPass(s, 0)).toBe(false);
    expect(canPass(s, 1)).toBe(true);
  });
});

describe('livesAfterLoss', () => {
  it('loses one life normally', () => {
    expect(livesAfterLoss(3, false, false)).toBe(2);
    expect(livesAfterLoss(1, false, false)).toBe(0);
  });
  it('goes out on the last life when firstSwims and someone already swam', () => {
    expect(livesAfterLoss(1, true, true)).toBe(-1);
    expect(livesAfterLoss(1, true, false)).toBe(0);
    expect(livesAfterLoss(2, true, true)).toBe(1);
  });
});
