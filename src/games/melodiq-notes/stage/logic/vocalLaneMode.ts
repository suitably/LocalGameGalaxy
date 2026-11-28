/** This device's vocal lane choice, cached for the render loop (a change on another tab applies after a reload). */
import { storage, STORAGE_KEYS } from '../../../../lib/storage';
import type { VocalLaneMode } from './vocalLane';

export const parseVocalLaneMode = (raw: string | null): VocalLaneMode =>
  raw === 'off' || raw === 'pitch' ? raw : 'lyrics';

let cached: VocalLaneMode | null = null;

export function getVocalLaneMode(): VocalLaneMode {
  cached ??= parseVocalLaneMode(storage.get(STORAGE_KEYS.MELODIQ_NOTES_VOCAL_LANE));
  return cached;
}

export function setVocalLaneMode(mode: VocalLaneMode) {
  cached = mode;
  storage.set(STORAGE_KEYS.MELODIQ_NOTES_VOCAL_LANE, mode);
}
