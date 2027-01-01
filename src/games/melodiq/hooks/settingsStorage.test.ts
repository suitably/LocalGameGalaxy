import { beforeEach, describe, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import {
  getHelperToken,
  getHelperUrl,
  isHelperActive,
  setHelperActive,
  setHelperServer,
} from '../../../lib/companion/companionSettings';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  persistSettings,
  persistSingleSetting,
  type SettingsState,
} from './settingsStorage';

const CUSTOM: SettingsState = {
  showDebugOverlay: true,
  showDevSlider: true,
  showNoteLabels: false,
  showVideoErrors: true,
  customLayouts: { 1: '2', 2: '1.2' },
  cardSize: 'large',
  customTarget: 4,
  songVolume: 0.25,
  masterVolume: 0.5,
  vocalsVolume: 0.1,
  goldenNoteMultiplier: 3.5,
  defaultViewMode: 'grid',
  autoplayNoPlayersDelay: 3,
  autoplayWithPlayersDelay: 7,
  hideBackgroundVideo: true,
  fallbackBackgroundUrl: 'http://example.test/bg.jpg',
  lyricsScale: 1.4,
  enableLyricsZoom: true,
  lyricsLines: 3,
  lyricsRows: 1,
  lyricsMinFit: 0.8,
  lyricsPosition: 'center',
  audioPlaybackMode: 'original',
  showScoreboardQrCode: false,
  micLatency: -40,
};

describe('settingsStorage', () => {
  beforeEach(() => storage.clear());

  it('loads the defaults from empty storage', () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('round-trips every setting', () => {
    persistSettings(CUSTOM);
    expect(loadSettings()).toEqual(CUSTOM);
  });

  it('keeps the stored format', () => {
    persistSettings(CUSTOM);
    expect(storage.get(STORAGE_KEYS.MELODIQ_SHOW_OVERLAY)).toBe('true');
    expect(storage.get(STORAGE_KEYS.MELODIQ_SONG_VOLUME)).toBe('0.25');
    expect(storage.get(STORAGE_KEYS.MELODIQ_CUSTOM_LAYOUTS)).toBe('{"1":"2","2":"1.2"}');
    expect(storage.get(STORAGE_KEYS.MELODIQ_LYRICS_ROWS)).toBe('1');
  });

  it('persists a single setting without touching the others', () => {
    persistSingleSetting('songVolume', 0.3);
    expect(storage.get(STORAGE_KEYS.MELODIQ_SONG_VOLUME)).toBe('0.3');
    expect(storage.get(STORAGE_KEYS.MELODIQ_MASTER_VOLUME)).toBe('');
  });

  it('falls back to the default for corrupt numbers and JSON', () => {
    storage.set(STORAGE_KEYS.MELODIQ_SONG_VOLUME, 'abc');
    storage.set(STORAGE_KEYS.MELODIQ_CUSTOM_TARGET_COLUMNS, 'x');
    storage.set(STORAGE_KEYS.MELODIQ_CUSTOM_LAYOUTS, '{broken');
    const loaded = loadSettings();
    expect(loaded.songVolume).toBe(DEFAULT_SETTINGS.songVolume);
    expect(loaded.customTarget).toBe(DEFAULT_SETTINGS.customTarget);
    expect(loaded.customLayouts).toEqual(DEFAULT_SETTINGS.customLayouts);
  });

  it('treats a missing boolean as its default', () => {
    expect(loadSettings().showNoteLabels).toBe(true);
    storage.set(STORAGE_KEYS.MELODIQ_SHOW_NOTE_LABELS, 'false');
    expect(loadSettings().showNoteLabels).toBe(false);
  });

  // #2599: the address and the switch belong to the whole app, a reset of Melodiq leaves them alone
  it('resets without touching the companion server of a device that has none yet', () => {
    persistSettings(CUSTOM);
    persistSettings(DEFAULT_SETTINGS);
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(isHelperActive()).toBe(true);
    expect(storage.get(STORAGE_KEYS.HELPER_ACTIVE)).toBe('');
    expect(storage.get(STORAGE_KEYS.HELPER_URL)).toBe('');
  });

  it.each([true, false])('resets without touching a paired server (switched on: %s)', (active) => {
    setHelperServer('http://nas:3000', 'key');
    setHelperActive(active);
    persistSettings(DEFAULT_SETTINGS);
    expect(getHelperUrl()).toBe('http://nas:3000');
    expect(getHelperToken()).toBe('key');
    expect(isHelperActive()).toBe(active);
  });
});
