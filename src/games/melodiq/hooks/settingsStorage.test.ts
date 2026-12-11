import { beforeEach, describe, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  persistSettings,
  persistSingleSetting,
  resetSettingsState,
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
  helperUrl: 'http://helper.local:1234',
  enableHelper: true,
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

  it('keeps the helper connection when resetting to defaults', () => {
    const next = resetSettingsState(CUSTOM);
    expect(next).toEqual({
      ...DEFAULT_SETTINGS,
      helperUrl: CUSTOM.helperUrl,
      enableHelper: CUSTOM.enableHelper,
    });
  });
});
