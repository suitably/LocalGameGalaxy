import { describe, expect, it } from 'vitest';
import { isClaimList, onlyStrings } from './persistedClaims';

describe('persistedClaims', () => {
  it('accepts a saved claim list and drops non-string entries', () => {
    expect(isClaimList(['p1', 'p2'])).toBe(true);
    expect(onlyStrings(['p1', 3, null, 'p2'])).toEqual(['p1', 'p2']);
  });
  it('rejects null, objects and wrong types', () => {
    for (const v of [null, {}, 'x', 1, true]) expect(isClaimList(v)).toBe(false);
  });
});
