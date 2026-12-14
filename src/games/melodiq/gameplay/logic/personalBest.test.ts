import { describe, expect, it } from 'vitest';
import { isPersonalBest } from './personalBest';

describe('isPersonalBest', () => {
  it('is a record for the first score ever', () => {
    expect(isPersonalBest(100, [])).toBe(true);
  });

  it('is a record when higher than all earlier scores', () => {
    expect(isPersonalBest(300, [{ score: 100 }, { score: 200 }])).toBe(true);
  });

  it('is no record when lower than the best', () => {
    expect(isPersonalBest(150, [{ score: 100 }, { score: 200 }])).toBe(false);
  });

  it('is no record on a tie with an earlier best', () => {
    expect(isPersonalBest(200, [{ score: 200 }, { score: 100 }])).toBe(false);
  });
});
