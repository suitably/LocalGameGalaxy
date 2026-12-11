import { describe, expect, it } from 'vitest';
import { liveScore, totalScore } from './noteScoring';

describe('totalScore', () => {
  it('sums all tracks and rounds once', () => {
    expect(totalScore({ 0: 100.4, 1: 200.4 })).toBe(301);
  });

  it('is 0 without scores', () => {
    expect(totalScore({})).toBe(0);
  });
});

describe('liveScore', () => {
  it('keeps the earlier part after a part switch, so live equals the final total', () => {
    const scores: Record<number, number> = { 0: 400.2, 1: 0 };
    expect(liveScore(scores)).toBe(400);
    scores[1] += 150.4;
    expect(liveScore(scores)).toBe(totalScore(scores));
    expect(liveScore(scores)).toBe(551);
  });
});
