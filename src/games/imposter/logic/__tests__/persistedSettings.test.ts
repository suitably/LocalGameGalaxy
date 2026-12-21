import { describe, it, expect } from 'vitest';
import { isImposterSettings } from '../persistedSettings';

describe('isImposterSettings', () => {
  it('accepts a real saved value', () => {
    expect(
      isImposterSettings({
        imposterCount: 1,
        isManualImposterCount: false,
        timerMinutes: 5,
        timerSeconds: 0,
        selectedCategoryIds: ['a'],
      }),
    ).toBe(true);
  });
  it('rejects null, arrays and wrong types', () => {
    for (const v of [null, [], 'x', 1, {}, { selectedCategoryIds: 'a' }]) {
      expect(isImposterSettings(v)).toBe(false);
    }
  });
});
