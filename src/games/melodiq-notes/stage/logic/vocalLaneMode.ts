/** This device's vocal lane choice, cached for the render loop (a change on another tab applies after a reload). */
import { STORAGE_KEYS } from '../../../../lib/storage';
import { createStoredScalar } from '../../../../lib/storedScalar';
import type { VocalLaneMode } from './vocalLane';

const parseVocalLaneMode = (raw: string | null): VocalLaneMode =>
  raw === 'off' || raw === 'pitch' ? raw : 'lyrics';

const stored = createStoredScalar(STORAGE_KEYS.MELODIQ_NOTES_VOCAL_LANE, parseVocalLaneMode);

export const getVocalLaneMode = stored.get;
export const setVocalLaneMode = stored.set;
export const subscribeVocalLaneMode = stored.subscribe;
