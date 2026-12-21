import { describe, it, expect } from 'vitest';
import { canCompleteOhHellRound } from './ohHellEngine';

describe('canCompleteOhHellRound', () => {
  it('allows rounds until the sequence is exhausted', () => {
    expect(canCompleteOhHellRound(0, 3)).toBe(true);
    expect(canCompleteOhHellRound(2, 3)).toBe(true);
  });
  it('rejects completing a round after the last one', () => {
    expect(canCompleteOhHellRound(3, 3)).toBe(false);
  });
});
