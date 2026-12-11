import { describe, expect, it } from 'vitest';
import { isSettingVisible } from './settingsSectionTypes';

describe('isSettingVisible', () => {
  it('shows everything without a key list', () => {
    expect(isSettingVisible(undefined, 'micLatency')).toBe(true);
  });

  it('shows only listed keys', () => {
    expect(isSettingVisible(['songVolume'], 'songVolume')).toBe(true);
    expect(isSettingVisible(['songVolume'], 'micLatency')).toBe(false);
  });
});
