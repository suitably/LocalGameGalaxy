import { describe, it, expect } from 'vitest';
import { isSavedSession } from '../savedSession';

describe('isSavedSession', () => {
  it('accepts a real saved value', () => {
    expect(
      isSavedSession({ scope: 'local', state: { scriptId: 'x', players: [], game: {} } }),
    ).toBe(true);
  });
  it('rejects null, arrays and wrong types', () => {
    for (const v of [null, [], 'x', 1, {}, { scope: 1, state: {} }, { scope: 's', state: null }]) {
      expect(isSavedSession(v)).toBe(false);
    }
  });
});
