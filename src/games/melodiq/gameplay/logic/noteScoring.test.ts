import { describe, expect, it } from 'vitest';
import { totalScore } from './noteScoring';

describe('totalScore', () => {
  it('sums all tracks and rounds once', () => {
    expect(totalScore({ 0: 100.4, 1: 200.4 })).toBe(301);
  });

  it('is 0 without scores', () => {
    expect(totalScore({})).toBe(0);
  });
});
