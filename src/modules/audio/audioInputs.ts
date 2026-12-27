/**
 * This device's microphones and which of them games may use (`MELODIQ_MIC_SLOTS`)
 * [ID: MODULE-AUDIO-INPUTS]
 */
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { MicrophoneManager } from './MicrophoneManager';

/** Entries Chrome adds for the system's choice; each stands for a microphone listed again. */
const ALIAS_IDS = ['default', 'communications'];

type InputDevice = Pick<MediaDeviceInfo, 'deviceId'>;

/** The one microphone of this device; null when there are none or several. */
export function onlyMicrophone(devices: readonly InputDevice[]): string | null {
  const known = devices.filter((d) => d.deviceId);
  const real = known.filter((d) => !ALIAS_IDS.includes(d.deviceId));
  const candidates = real.length > 0 ? real : known.slice(0, 1);
  return candidates.length === 1 ? candidates[0].deviceId : null;
}

/** `slots` with a microphone for the first local singer: the first slot if set, else `deviceId`. */
export function slotsWithMicrophone(slots: readonly string[], deviceId: string): string[] {
  if (slots[0]) return [...slots];
  return [deviceId, ...slots.slice(1).filter((id) => id !== deviceId)];
}

/** Why a microphone did not open: not allowed by the user or browser, or none that works. */
export type MicrophoneFailure = 'denied' | 'unavailable';

/** Reads the error of `getUserMedia` (`MicrophoneManager.start`, `requestAudioInputs`). */
export const microphoneFailureOf = (error: unknown): MicrophoneFailure =>
  (error as { name?: unknown } | null)?.name === 'NotAllowedError' ? 'denied' : 'unavailable';

export interface AudioInputs {
  devices: MediaDeviceInfo[];
  /** The only microphone, else the one the browser opens by default. */
  defaultId: string;
}

/** Asks for the microphone permission and lists the inputs; rejects when it is not given. */
export async function requestAudioInputs(): Promise<AudioInputs> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  try {
    const devices = await MicrophoneManager.getDevices();
    // Labels need the permission; the singer dialog shows them without asking again
    const labels = devices.filter((d) => d.label).map((d) => [d.deviceId, d.label]);
    storage.setJson(STORAGE_KEYS.MELODIQ_MIC_ORIGINAL_NAMES, Object.fromEntries(labels));
    const opened = stream.getAudioTracks()[0]?.getSettings().deviceId;
    return { devices, defaultId: onlyMicrophone(devices) ?? (opened || ALIAS_IDS[0]) };
  } finally {
    stream.getTracks().forEach((track) => track.stop());
  }
}

/**
 * Switches the only microphone on when nobody ever chose one here (#1285). Returns the enabled
 * ids, or null when nothing changed: a microphone switched off by hand stays off.
 */
export function enableOnlyMicrophone(devices: readonly InputDevice[]): string[] | null {
  if (storage.get(STORAGE_KEYS.MELODIQ_MIC_SLOTS)) return null;
  const only = onlyMicrophone(devices);
  if (!only) return null;
  storage.setJson(STORAGE_KEYS.MELODIQ_MIC_SLOTS, [only]);
  return [only];
}
