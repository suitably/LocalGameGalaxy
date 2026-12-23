import { randomInt } from '../../../lib/secureRandom';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { generateUUID } from '../../../lib/uuid';
import { isStoredClientProfile, readStringList } from './persistedState';

export interface ClientProfile {
  name: string;
  hue: number;
  micDeviceId?: string;
  displayMode?: 'lyrics' | 'self' | 'all';
  latency?: number;
  /** Microphone input gain in percent (0–200, default 100). */
  micGain?: number;
  deviceId: string;
}

export const MIC_GAIN_MIN = 0;
export const MIC_GAIN_MAX = 200;
export const MIC_GAIN_DEFAULT = 100;

/** Gain factor for `MicrophoneManager` from a stored percentage (missing/invalid → 1, clamped 0–2). */
export const micGainFactor = (percent: number | undefined): number => {
  if (typeof percent !== 'number' || !Number.isFinite(percent)) return MIC_GAIN_DEFAULT / 100;
  return Math.min(MIC_GAIN_MAX, Math.max(MIC_GAIN_MIN, percent)) / 100;
};

const DEFAULT_TRACKER_URLS = ['wss://tracker.openwebtorrent.com', 'wss://tracker.webtorrent.dev'];

/** Tracker URLs: `?tracker=` query params win, then stored settings, then the public defaults. */
export const resolveTrackerUrls = (search: string): string[] => {
  const fromUrl = new URLSearchParams(search).getAll('tracker');
  if (fromUrl.length > 0) return fromUrl;
  const stored = readStringList(STORAGE_KEYS.MELODIQ_TRACKER_URLS);
  if (stored.length > 0) return stored;
  return DEFAULT_TRACKER_URLS;
};

/** Name and device of this browser in the party lobby; a phone joined through the lobby plays as them. */
export interface PartyIdentity {
  id: string;
  name: string;
}

/** Stored phone profile (completed with defaults) or a fresh random one, persisted on creation. */
export const loadClientProfile = (party?: PartyIdentity | null): ClientProfile => {
  const profile = loadStoredProfile();
  return party ? { ...profile, name: party.name, deviceId: party.id } : profile;
};

const loadStoredProfile = (): ClientProfile => {
  const parsed = storage.getValidated(STORAGE_KEYS.CLIENT_PROFILE, isStoredClientProfile, null);
  if (parsed) {
    if (!parsed.displayMode) parsed.displayMode = 'lyrics';
    if (!parsed.deviceId) {
      parsed.deviceId = generateUUID();
      storage.setJson(STORAGE_KEYS.CLIENT_PROFILE, parsed);
    }
    return parsed;
  }
  const fresh: ClientProfile = {
    name: 'Phone',
    hue: randomInt(360),
    displayMode: 'lyrics',
    deviceId: generateUUID(),
  };
  storage.setJson(STORAGE_KEYS.CLIENT_PROFILE, fresh);
  return fresh;
};
