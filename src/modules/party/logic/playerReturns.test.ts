import { describe, expect, it } from 'vitest';
import { createReturnWatch } from './playerReturns';

describe('createReturnWatch', () => {
  it('reports a player who appears or comes back, not one who leaves', () => {
    const returned = createReturnWatch();
    expect(returned(['h', 'a'])).toBe(true);
    expect(returned(['h', 'a'])).toBe(false);
    expect(returned(['h'])).toBe(false);
    expect(returned(['h', 'a'])).toBe(true);
  });
});
