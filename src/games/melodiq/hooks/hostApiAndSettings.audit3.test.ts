import { describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { loadSettings, DEFAULT_SETTINGS } from './settingsStorage';

describe('melodiq host api and settings (audit3)', () => {
  it('LX-15: a stored `null` for the custom layouts falls back to the default layouts', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    storage.set(STORAGE_KEYS.MELODIQ_CUSTOM_LAYOUTS, 'null');
    expect(loadSettings().customLayouts).toEqual(DEFAULT_SETTINGS.customLayouts);
  });
});
