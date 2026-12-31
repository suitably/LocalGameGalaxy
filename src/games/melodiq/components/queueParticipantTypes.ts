import { BOT_PROFILE_ID } from '../logic/botProfile';
import type { MelodiqParticipant } from '../types';

/** A singer in a queue item or in the current song (shape stored in `QueueItem.participants`). */
export type ParticipantEntry = Partial<
  Pick<MelodiqParticipant, 'profileId' | 'deviceId' | 'name' | 'hue' | 'isRemote'>
>;

/** A profile that can be added as a participant (local profile, connected phone or the bot). */
export interface ParticipantProfile {
  id: string;
  name: string;
  hue?: number;
  peerId?: string;
  isRemote?: boolean;
}

export { BOT_PROFILE_ID };

/** Id of a singer's row in the singer dialog. */
export const participantRowId = (p: ParticipantEntry, index: number): string =>
  p.profileId || p.deviceId || `temp-${index}`;

export const isLocalHuman = (p: ParticipantEntry): boolean =>
  !p.isRemote && p.profileId !== BOT_PROFILE_ID;

/** Index of a local human among the local humans before it (= its microphone slot). */
export const localSlotIndexOf = (participants: ParticipantEntry[], index: number): number =>
  participants.slice(0, index).filter(isLocalHuman).length;

export const isParticipating = (
  participants: ParticipantEntry[],
  profile: ParticipantProfile,
): boolean =>
  participants.some(
    (p) =>
      p.profileId === profile.id ||
      p.deviceId === profile.id ||
      (!!profile.peerId && p.deviceId === profile.peerId),
  );

/** A connected phone as the host's WebRTC context lists it. */
interface SelectablePeer {
  peerId: string;
  deviceId?: string;
  name: string;
  hue?: number;
}

/**
 * Everyone who can be added as a singer (without the bot): the host's local profiles and the
 * connected phones. Phones get this list from the host, since they know neither.
 */
export function buildSelectableProfiles(
  localProfiles: ParticipantProfile[],
  peers: SelectablePeer[],
): ParticipantProfile[] {
  const remote = peers.map((peer) => ({
    id: peer.deviceId || peer.peerId, // deviceId matches what queue participants store
    peerId: peer.peerId,
    name: peer.name,
    hue: peer.hue || 0,
    isRemote: true,
  }));
  const local = localProfiles.map((p) => ({ id: p.id, name: p.name, hue: p.hue }));
  return [...local, ...remote];
}
