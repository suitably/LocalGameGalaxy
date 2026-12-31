/**
 * Who sings a song: one request path for every song [ID: LOGIC-MELODIQ-SONG-PARTICIPANTS]
 *
 * A song is either the one playing (`current`) or a queue entry (`queue`). Both keep their own
 * singer list and both are changed the same way: `toggleParticipant` / `moveParticipant` on the
 * host, and from phones the `participants.toggle` / `participants.reorder` request events on the
 * Melodiq room events channel (`itemId` set = queue entry, missing = the playing song). The host
 * checks every request with one rule (`canEditParticipants`).
 */
import type { QueueItem } from '../hooks/queueContext';
import type { ToggleParticipantProfile } from './queueParticipantUtils';
import {
  canEditQueueItem,
  isIndex,
  nonEmptyString,
  parseProfile,
  type QueuePeer,
} from './queueRoom';
import { isRecord } from '../../../lib/utils/isRecord';

/** The song whose singers are shown or changed. */
export type SongTarget = { kind: 'current' } | { kind: 'queue'; itemId: string };

export const CURRENT_SONG: SongTarget = { kind: 'current' };
export const queuedSong = (itemId: string): SongTarget => ({ kind: 'queue', itemId });

const targetOf = (itemId: string | undefined): SongTarget =>
  itemId ? queuedSong(itemId) : CURRENT_SONG;
const itemIdOf = (target: SongTarget): { itemId?: string } =>
  target.kind === 'queue' ? { itemId: target.itemId } : {};

/** Phone to host requests; `from` is stamped by the host transport (the phone's device id). */
export type ParticipantsRequest =
  | {
      type: 'participants.toggle';
      from: string;
      itemId?: string;
      deviceId: string;
      profile?: ToggleParticipantProfile;
    }
  | {
      type: 'participants.reorder';
      from: string;
      itemId?: string;
      startIndex: number;
      endIndex: number;
    };

type WithoutFrom<R> = R extends unknown ? Omit<R, 'from'> : never;
export type ParticipantsRequestPayload = WithoutFrom<ParticipantsRequest>;

/** The toggle request a phone sends; only the profile fields the host needs go on the wire. */
export const toggleRequest = (
  target: SongTarget,
  deviceId: string,
  profile?: ToggleParticipantProfile,
): ParticipantsRequestPayload => ({
  type: 'participants.toggle',
  ...itemIdOf(target),
  deviceId,
  // Without a profile the host uses the sender's own name and colour
  ...(profile && {
    profile: {
      name: profile.name,
      hue: profile.hue,
      isRemote: profile.isRemote,
      peerId: profile.peerId,
    },
  }),
});

export const reorderRequest = (
  target: SongTarget,
  startIndex: number,
  endIndex: number,
): ParticipantsRequestPayload => ({
  type: 'participants.reorder',
  ...itemIdOf(target),
  startIndex,
  endIndex,
});

/** Narrows a received room event to a valid request, or null. */
export function parseParticipantsRequest(data: unknown): ParticipantsRequest | null {
  if (!isRecord(data) || !nonEmptyString(data.from)) return null;
  if (data.itemId !== undefined && !nonEmptyString(data.itemId)) return null;
  const base = { from: data.from, ...(data.itemId ? { itemId: data.itemId } : {}) };
  if (data.type === 'participants.toggle') {
    if (!nonEmptyString(data.deviceId)) return null;
    const profile = parseProfile(data.profile);
    return { type: data.type, ...base, deviceId: data.deviceId, ...(profile ? { profile } : {}) };
  }
  if (data.type === 'participants.reorder') {
    if (!isIndex(data.startIndex) || !isIndex(data.endIndex)) return null;
    return { type: data.type, ...base, startIndex: data.startIndex, endIndex: data.endIndex };
  }
  return null;
}

/**
 * Managers edit the singers of every song; contributors those of the queue entries they added.
 * (Everyone may toggle themselves; that is checked by the host handler.)
 */
export function canEditParticipants(
  role: string | undefined,
  target: SongTarget,
  queue: QueueItem[],
  from: string,
): boolean {
  const item =
    target.kind === 'queue' ? queue.find((entry) => entry.id === target.itemId) : undefined;
  return canEditQueueItem(role, item, from);
}

export interface ParticipantsHostDeps {
  getRole: (deviceId: string) => string | undefined;
  /** The connected phone with this device id; requests from unknown senders are ignored. */
  getPeer: (deviceId: string) => QueuePeer | undefined;
  getQueue: () => QueueItem[];
  toggle: (target: SongTarget, deviceId: string, profile: ToggleParticipantProfile) => void;
  reorder: (target: SongTarget, startIndex: number, endIndex: number) => void;
  onDenied?: (request: ParticipantsRequest, role: string | undefined) => void;
}

/** Host handler for one room event: applies a permitted request from a connected phone. */
export function handleParticipantsEvent(event: unknown, deps: ParticipantsHostDeps): void {
  const req = parseParticipantsRequest(event);
  if (!req) return;
  const peer = deps.getPeer(req.from);
  if (!peer) return;
  const role = deps.getRole(req.from);
  const target = targetOf(req.itemId);
  const mayEdit = canEditParticipants(role, target, deps.getQueue(), req.from);
  if (req.type === 'participants.reorder') {
    if (!mayEdit) return deps.onDenied?.(req, role);
    return deps.reorder(target, req.startIndex, req.endIndex);
  }
  const isSelf = req.deviceId === req.from || req.deviceId === peer.peerId;
  if (!isSelf && !mayEdit) return deps.onDenied?.(req, role);
  const profile = req.profile ?? { name: peer.name, hue: peer.hue };
  // Without edit rights the sender may only toggle itself: never trust a foreign peerId
  deps.toggle(
    target,
    req.deviceId,
    mayEdit || !profile.peerId ? profile : { ...profile, peerId: peer.peerId },
  );
}
