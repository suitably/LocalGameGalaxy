/**
 * Pure roster rules for a Melodiq singing session [ID: LOGIC-MELODIQ-SESSION-ROSTER]
 *
 * Which participants become players and which microphone each local singer gets.
 * No audio, WebRTC or React — `useSessionPlayers` turns these configs into `PlayerRuntime`s.
 */
import { STORAGE_KEYS } from '../../../../lib/storage';
import { loadStartingSingers } from '../../logic/lastSingers';
import { newPhoneParticipant } from '../../logic/queueParticipantUtils';
import { BOT_HUE, BOT_NAME, BOT_PROFILE_ID } from '../../logic/botProfile';
import { STORED_SINGER_VOLUME, RUNTIME_SINGER_VOLUME } from '../../logic/singerDefaults';
import type { MelodiqParticipant, UserProfile } from '../../types';
import { isProfileEntry, readList, readSlotList } from '../../logic/persistedState';

export { BOT_PROFILE_ID };

/** Constructor input of `PlayerRuntime`. */
export type PlayerConfig = UserProfile & {
  deviceId?: string;
  volume?: number;
  muted?: boolean;
  latency?: number;
  isRemote?: boolean;
  hidePitch?: boolean;
  /** A phone's own "watch only" choice (runtime only, never persisted); see `hidePitchFor`. */
  watchOnly?: boolean;
};

export const BOT_PLAYER_CONFIG: PlayerConfig = {
  id: BOT_PROFILE_ID,
  name: BOT_NAME,
  hue: BOT_HUE,
  deviceId: BOT_PROFILE_ID,
  volume: STORED_SINGER_VOLUME,
  muted: false,
  latency: 0,
  isRemote: false,
};

export interface SessionInputs {
  /** `null` when no profiles were ever saved on this device. */
  profiles: UserProfile[] | null;
  activeSession: MelodiqParticipant[];
  micSlots: string[];
}

/** Reads profiles, the singers (unless overridden; else the last singers) and mic slots from storage. */
export function loadSessionInputs(override?: MelodiqParticipant[] | null): SessionInputs {
  const profiles = readList(STORAGE_KEYS.PROFILES, isProfileEntry);
  const activeSession = override ?? loadStartingSingers();
  const micSlots = readSlotList(STORAGE_KEYS.MELODIQ_MIC_SLOTS);
  return { profiles, activeSession, micSlots };
}

type RosterEntry = Partial<Pick<MelodiqParticipant, 'isRemote' | 'profileId'>>;

const usesLocalMic = (p: RosterEntry) => !p.isRemote && p.profileId !== BOT_PROFILE_ID;

/**
 * Gives local singers the mic slots in order; local singers without a slot are dropped.
 * Remote phones and the bot need no microphone and are kept as they are.
 */
export function assignMicSlots(
  activeSession: MelodiqParticipant[],
  micSlots: string[],
): MelodiqParticipant[] {
  let slot = 0;
  return activeSession
    .map((p) => (usesLocalMic(p) ? { ...p, deviceId: micSlots[slot++] || '' } : p))
    .filter((p) => !usesLocalMic(p) || p.deviceId !== '');
}

/**
 * Local singers that `assignMicSlots` would drop because their mic slot is empty, as 0-based
 * indices into `activeSession` (the UI warns about them).
 */
export function singersWithoutMic(activeSession: RosterEntry[], micSlots: string[]): number[] {
  let slot = 0;
  const missing: number[] = [];
  activeSession.forEach((p, index) => {
    if (usesLocalMic(p) && !micSlots[slot++]) missing.push(index);
  });
  return missing;
}

/** Player configs for the session start; participants without a saved profile are skipped. */
export function buildInitialConfigs(
  activeSession: MelodiqParticipant[],
  profiles: UserProfile[],
): PlayerConfig[] {
  return activeSession.flatMap((p): PlayerConfig[] => {
    if (p.profileId === BOT_PROFILE_ID) return [BOT_PLAYER_CONFIG];
    const profile = profiles.find((prof) => prof.id === p.profileId);
    if (!profile) return [];
    return [
      {
        ...profile,
        deviceId: p.deviceId,
        volume: p.volume ?? RUNTIME_SINGER_VOLUME,
        muted: p.muted ?? false,
        latency: p.latency ?? 0,
        isRemote: p.isRemote ?? false,
        hidePitch: p.hidePitch ?? false,
      },
    ];
  });
}

/** Every device and profile id the host listed for the session. */
export function collectSessionKeys(override: MelodiqParticipant[]): Set<string> {
  const keys = new Set<string>();
  for (const p of override) {
    if (p.deviceId) keys.add(p.deviceId);
    if (p.profileId) keys.add(p.profileId);
  }
  return keys;
}

/** Without a host list everyone is wanted; otherwise one of `ids` must be on it. */
export function isWantedByHost(
  override: MelodiqParticipant[] | null | undefined,
  ids: (string | undefined)[],
): boolean {
  if (override === null || override === undefined) return true;
  const keys = collectSessionKeys(override);
  return ids.some((id) => Boolean(id) && keys.has(id as string));
}

/** A connected phone as the host knows it. */
export interface JoiningPhone {
  deviceId?: string;
  peerId: string;
  name?: string;
  hue?: number;
}

/**
 * Host list with a phone that tapped a part mic added as a guest singer (same entry shape as a
 * phone toggled in the participant dialog). Null when nothing changes: no host list (everyone
 * sings already) or the phone is listed.
 */
export function addJoiningPhone(
  override: MelodiqParticipant[] | null | undefined,
  phone: JoiningPhone,
): MelodiqParticipant[] | null {
  if (!override) return null;
  if (isWantedByHost(override, [phone.deviceId, phone.peerId])) return null;
  const id = phone.deviceId || phone.peerId;
  return [
    ...override,
    {
      ...newPhoneParticipant(id, { isRemote: true, name: phone.name, hue: phone.hue }),
      profileId: id,
    },
  ];
}
