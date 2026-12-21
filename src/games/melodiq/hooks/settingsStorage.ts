import { storage, STORAGE_KEYS } from '../../../lib/storage';

export interface SettingsState {
  showDebugOverlay: boolean;
  showDevSlider: boolean;
  showNoteLabels: boolean;
  showVideoErrors: boolean;
  customLayouts: Record<number, string>;
  cardSize: string;
  customTarget: number;
  songVolume: number;
  masterVolume: number;
  vocalsVolume: number;
  helperUrl: string;
  enableHelper: boolean;
  goldenNoteMultiplier: number;
  defaultViewMode: 'list' | 'grid';
  autoplayNoPlayersDelay: number;
  autoplayWithPlayersDelay: number;
  hideBackgroundVideo: boolean;
  fallbackBackgroundUrl: string;
  lyricsScale: number;
  enableLyricsZoom: boolean;
  lyricsLines: number;
  lyricsRows: 1 | 2;
  lyricsMinFit: number;
  lyricsPosition: 'bottom' | 'center';
  audioPlaybackMode: 'separated' | 'original';
  showScoreboardQrCode: boolean;
  micLatency: number;
}

interface SettingDescriptor<T> {
  storageKey: string;
  default: T;
  /** Reads the raw stored string (`''` when missing); falls back to `default` on bad data. */
  parse: (raw: string) => T;
  serialize: (value: T) => string;
}

type SettingDescriptors = { [K in keyof SettingsState]: SettingDescriptor<SettingsState[K]> };

const bool = (storageKey: string, def: boolean): SettingDescriptor<boolean> => ({
  storageKey,
  default: def,
  parse: (raw) => (raw === '' ? def : raw === 'true'),
  serialize: String,
});

const num = (
  storageKey: string,
  def: number,
  read: (raw: string) => number,
): SettingDescriptor<number> => ({
  storageKey,
  default: def,
  parse: (raw) => {
    if (!raw) return def;
    const n = read(raw);
    return Number.isNaN(n) ? def : n;
  },
  serialize: String,
});

const int = (storageKey: string, def: number) => num(storageKey, def, (raw) => parseInt(raw, 10));
const float = (storageKey: string, def: number) => num(storageKey, def, parseFloat);

/** A string setting; `T` narrows it to a union (stored values are not validated). */
const text = <T extends string>(storageKey: string, def: T): SettingDescriptor<T> => ({
  storageKey,
  default: def,
  parse: (raw) => (raw || def) as T,
  serialize: String,
});

const DEFAULT_CUSTOM_LAYOUTS: Record<number, string> = { 1: '1', 2: '1.1', 3: '1.2', 4: '2.2' };

/** The single list of settings: storage key, default and stored format of each. */
const DESCRIPTORS: SettingDescriptors = {
  showDebugOverlay: bool(STORAGE_KEYS.MELODIQ_SHOW_OVERLAY, false),
  showDevSlider: bool(STORAGE_KEYS.MELODIQ_SHOW_SLIDER, false),
  showNoteLabels: bool(STORAGE_KEYS.MELODIQ_SHOW_NOTE_LABELS, true),
  showVideoErrors: bool(STORAGE_KEYS.MELODIQ_SHOW_VIDEO_ERRORS, false),
  customLayouts: {
    storageKey: STORAGE_KEYS.MELODIQ_CUSTOM_LAYOUTS,
    default: DEFAULT_CUSTOM_LAYOUTS,
    parse: (raw) => {
      if (!raw) return { ...DEFAULT_CUSTOM_LAYOUTS };
      try {
        const parsed: unknown = JSON.parse(raw);
        if (parsed === null || typeof parsed !== 'object') return { ...DEFAULT_CUSTOM_LAYOUTS };
        return parsed as Record<number, string>;
      } catch {
        return { ...DEFAULT_CUSTOM_LAYOUTS };
      }
    },
    serialize: (value) => JSON.stringify(value),
  },
  cardSize: text<string>(STORAGE_KEYS.MELODIQ_CARD_SIZE, 'small'),
  customTarget: int(STORAGE_KEYS.MELODIQ_CUSTOM_TARGET_COLUMNS, 6),
  songVolume: float(STORAGE_KEYS.MELODIQ_SONG_VOLUME, 0.7),
  masterVolume: float(STORAGE_KEYS.MELODIQ_MASTER_VOLUME, 1.0),
  vocalsVolume: float(STORAGE_KEYS.MELODIQ_VOCALS_VOLUME, 1.0),
  helperUrl: text<string>(STORAGE_KEYS.HELPER_URL, 'http://localhost:3000'),
  enableHelper: bool(STORAGE_KEYS.HELPER_ACTIVE, false),
  goldenNoteMultiplier: float(STORAGE_KEYS.MELODIQ_GOLDEN_NOTE_MULTIPLIER, 2.0),
  defaultViewMode: text<SettingsState['defaultViewMode']>(
    STORAGE_KEYS.MELODIQ_DEFAULT_VIEW_MODE,
    'list',
  ),
  autoplayNoPlayersDelay: int(STORAGE_KEYS.MELODIQ_AUTOPLAY_NO_PLAYERS, 10),
  autoplayWithPlayersDelay: int(STORAGE_KEYS.MELODIQ_AUTOPLAY_WITH_PLAYERS, 0),
  hideBackgroundVideo: bool(STORAGE_KEYS.MELODIQ_HIDE_BACKGROUND_VIDEO, false),
  fallbackBackgroundUrl: text<string>(STORAGE_KEYS.MELODIQ_FALLBACK_BACKGROUND_URL, ''),
  lyricsScale: float(STORAGE_KEYS.MELODIQ_LYRICS_SCALE, 1.0),
  enableLyricsZoom: bool(STORAGE_KEYS.MELODIQ_ENABLE_LYRICS_ZOOM, false),
  lyricsLines: int(STORAGE_KEYS.MELODIQ_LYRICS_LINES, 2),
  lyricsRows: {
    storageKey: STORAGE_KEYS.MELODIQ_LYRICS_ROWS,
    default: 2,
    parse: (raw) => (raw === '1' ? 1 : 2),
    serialize: String,
  },
  lyricsMinFit: float(STORAGE_KEYS.MELODIQ_LYRICS_MIN_FIT, 0.6),
  lyricsPosition: text<SettingsState['lyricsPosition']>(
    STORAGE_KEYS.MELODIQ_LYRICS_POSITION,
    'bottom',
  ),
  audioPlaybackMode: text<SettingsState['audioPlaybackMode']>(
    STORAGE_KEYS.MELODIQ_AUDIO_PLAYBACK_MODE,
    'separated',
  ),
  showScoreboardQrCode: bool(STORAGE_KEYS.MELODIQ_SHOW_SCOREBOARD_QR_CODE, true),
  micLatency: int(STORAGE_KEYS.MELODIQ_MIC_LATENCY, 0),
};

const SETTING_KEYS = Object.keys(DESCRIPTORS) as (keyof SettingsState)[];

/** Calls `fn` once per setting; the generic key keeps value and descriptor types matched. */
const mapSettings = (fn: <K extends keyof SettingsState>(key: K) => SettingsState[K]) => {
  const out: Partial<Record<keyof SettingsState, unknown>> = {};
  for (const key of SETTING_KEYS) out[key] = fn(key);
  return out as SettingsState;
};

/** Default/Factory settings */
export const DEFAULT_SETTINGS: SettingsState = mapSettings((key) => DESCRIPTORS[key].default);

export const loadSettings = (): SettingsState =>
  mapSettings((key) => DESCRIPTORS[key].parse(storage.get(DESCRIPTORS[key].storageKey)));

export const persistSingleSetting = <K extends keyof SettingsState>(
  key: K,
  value: SettingsState[K],
) => {
  const d: SettingDescriptor<SettingsState[K]> = DESCRIPTORS[key];
  storage.set(d.storageKey, d.serialize(value));
};

export const persistSettings = (s: SettingsState) => {
  for (const key of SETTING_KEYS) persistSingleSetting(key, s[key]);
};

/** Factory defaults, except the companion helper connection, which a reset keeps. */
export const resetSettingsState = (current: SettingsState): SettingsState => ({
  ...DEFAULT_SETTINGS,
  helperUrl: current.helperUrl,
  enableHelper: current.enableHelper,
});

/**
 * The settings a TV shows or plays with. A cast TV has its own storage, so it only knows what the
 * host tells it: all of these on connect, and each change (`SETTINGS_UPDATE`).
 */
/** Settings a TV uses: a superset of the remotely editable `HOST_SETTING_KEYS` plus TV-only ones. */
export const TV_SETTING_KEYS = [
  'songVolume',
  'masterVolume',
  'vocalsVolume',
  'audioPlaybackMode',
  'hideBackgroundVideo',
  'fallbackBackgroundUrl',
  'showNoteLabels',
  'customLayouts',
  'lyricsScale',
  'enableLyricsZoom',
  'lyricsLines',
  'lyricsRows',
  'lyricsMinFit',
  'lyricsPosition',
  'showScoreboardQrCode',
] as const satisfies readonly (keyof SettingsState)[];

/** Keeps only the settings a TV uses (`TV_SETTING_KEYS`). */
export const pickTvSettings = (settings: Partial<SettingsState>): Partial<SettingsState> => {
  const out: Record<string, unknown> = {};
  for (const key of TV_SETTING_KEYS) if (settings[key] !== undefined) out[key] = settings[key];
  return out as Partial<SettingsState>;
};

/** The host's TV settings, sent to a TV when it connects. */
export const loadTvSettings = (): Partial<SettingsState> => pickTvSettings(loadSettings());
