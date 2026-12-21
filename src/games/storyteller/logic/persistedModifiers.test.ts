import { describe, expect, it } from 'vitest';
import { isStoredModifiers } from './persistedModifiers';

describe('isStoredModifiers', () => {
  it('accepts a saved value', () => {
    expect(isStoredModifiers({ blindMode: { enabled: true }, timeAttack: {} })).toBe(true);
  });
  it('rejects null, arrays and wrong types', () => {
    for (const v of [null, [], 'x', 1, true]) expect(isStoredModifiers(v)).toBe(false);
  });
});
