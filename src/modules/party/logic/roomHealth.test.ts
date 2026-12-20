import { describe, expect, it } from 'vitest';
import { HOST_AWAY_AFTER_MS, waitedTooLong } from './roomHealth';

describe('waitedTooLong', () => {
  it('counts only a real wait past the limit', () => {
    expect(waitedTooLong(null, 50_000, HOST_AWAY_AFTER_MS)).toBe(false);
    expect(waitedTooLong(0, HOST_AWAY_AFTER_MS, HOST_AWAY_AFTER_MS)).toBe(false);
    expect(waitedTooLong(0, HOST_AWAY_AFTER_MS + 1, HOST_AWAY_AFTER_MS)).toBe(true);
  });
});
