import type { MelodiqProfile, MelodiqParticipant, ActivePlayer } from '../types';
import { BOT_HUE, BOT_NAME, BOT_PROFILE_ID } from './botProfile';
import { STORED_SINGER_VOLUME } from './singerDefaults';

export function enrichQueueParticipants(
  activeSession: ActivePlayer[],
  storedProfiles: MelodiqProfile[],
): MelodiqParticipant[] {
  return activeSession.map((p) => {
    if (p.profileId === BOT_PROFILE_ID)
      return { ...p, name: BOT_NAME, hue: BOT_HUE, isRemote: false, deviceId: p.deviceId };
    const profile = storedProfiles.find((prof) => prof.id === p.profileId);
    return profile
      ? {
          ...p,
          name: profile.name,
          hue: profile.hue,
          isRemote: p.isRemote ?? false,
          deviceId: p.deviceId,
        }
      : { ...p, deviceId: p.deviceId };
  });
}

/** Profile data for a participant that is added by a toggle. */
export interface ToggleParticipantProfile {
  name?: string;
  hue?: number;
  isRemote?: boolean;
  peerId?: string;
}

/**
 * Adds or removes one participant. `id` is a device id or profile id; a participant also matches
 * when its device id is the profile's peer id. New entries use `id` as device and profile id.
 */
export function toggleParticipant(
  participants: MelodiqParticipant[],
  id: string,
  profile?: ToggleParticipantProfile,
): MelodiqParticipant[] {
  const matches = (p: MelodiqParticipant) =>
    p.deviceId === id || p.profileId === id || (!!profile?.peerId && p.deviceId === profile.peerId);
  if (participants.some(matches)) return participants.filter((p) => !matches(p));
  return [...participants, newPhoneParticipant(id, profile)];
}

/** The singer entry of a phone added by a toggle or a mic join (`id` = device id = profile id). */
export function newPhoneParticipant(
  id: string,
  profile?: ToggleParticipantProfile,
): MelodiqParticipant {
  return {
    profileId: id,
    deviceId: id,
    volume: STORED_SINGER_VOLUME,
    muted: false,
    latency: 0,
    isRemote: profile?.isRemote || false,
    name: profile?.name,
    hue: profile?.hue,
  };
}

/** `participants` plus the phone when it is not listed yet; the same array when it is. */
export function addParticipantIfAbsent(
  participants: MelodiqParticipant[],
  id: string,
  profile?: ToggleParticipantProfile,
): MelodiqParticipant[] {
  const listed = participants.some(
    (p) =>
      p.deviceId === id ||
      p.profileId === id ||
      (!!profile?.peerId && p.deviceId === profile.peerId),
  );
  return listed ? participants : [...participants, newPhoneParticipant(id, profile)];
}

/** Moves the participant at `startIndex` to `endIndex`; out-of-range indexes change nothing. */
export function moveParticipant(
  participants: MelodiqParticipant[],
  startIndex: number,
  endIndex: number,
): MelodiqParticipant[] {
  if (
    startIndex < 0 ||
    endIndex < 0 ||
    startIndex >= participants.length ||
    endIndex >= participants.length
  ) {
    return participants;
  }
  const next = [...participants];
  const [moved] = next.splice(startIndex, 1);
  next.splice(endIndex, 0, moved);
  return next;
}

/**
 * Singers of a new queue entry: `participants` plus the requesting phone, so the phone that
 * queues a song sings it. Only a connected phone (`connectedIds` known and holding `requesterId`)
 * is added; host-queued songs and unknown requesters change nothing.
 */
export function withRequesterSinger(
  participants: MelodiqParticipant[],
  requesterId: string | undefined,
  requesterName: string | undefined,
  connectedIds: ReadonlySet<string> | null,
): MelodiqParticipant[] {
  if (!requesterId || !connectedIds?.has(requesterId)) return participants;
  return addParticipantIfAbsent(participants, requesterId, { isRemote: true, name: requesterName });
}
