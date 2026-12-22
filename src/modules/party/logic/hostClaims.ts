/**
 * Which device a room follows as its host [ID: LOGIC-PARTY-HOST-CLAIMS] (ADR-0017)
 *
 * Pure. Judges a room state that its signer has said just now (`signingKeys.ts`). Only the host states
 * the room, so what is left to decide is a change of the host:
 * - a handover is signed by the current host and counts at once;
 * - a takeover is signed by the device that takes over, which proves nothing about the old host. It
 *   counts only if this device itself stopped hearing the old host, or the old host follows it.
 *   Until then it is held, and when that lasts, the person decides.
 * When two devices host at the same time, the one that has to yield follows the other, and its ping
 * takes its guests along.
 */
import { chosenStandbyId } from './hostJoin';
import { HOST_TIMEOUT_MS, rankHosts } from './partySession';
import type { PartyRoomState } from './universalPartyManager';

/** A device that never heard the host it knows (it just opened the room) waits only this long. */
const ARRIVAL_WAIT_MS = 10_000;
/** How long a returned host still believes that it was replaced while it was away. */
const RETURN_WINDOW_MS = 60_000;
/** A replaced host that says for this long that it hosts was there all the time. */
const HAND_BACK_AFTER_MS = 10_000;
/** Changes of the host a device may have missed. */
const MAX_EPOCH_JUMP = 1000;
/** On first contact; far above any real one (seconds since 1970). */
const MAX_HOST_EPOCH = 2 ** 40;

/** `hold`: maybe later, judge it again. `drop`: never. */
export type ClaimVerdict = 'apply' | 'hold' | 'drop';

/** Which host a device follows, as its signed ping says. */
export interface FollowedHostId {
  id: string;
  epoch: number;
}

/** This device's own absence as host: who was in the room when it began. */
export interface HostAbsence {
  endedAt: number;
  members: readonly string[];
}

/** What this device observed itself. */
export interface RoomEvidence {
  myId: string;
  now: number;
  /** Since when it hears the room without an outage of its own, and when it last heard anybody. */
  hearing: { since: number; last: number };
  /** When the current host last said, signed, that it hosts; unset if never. */
  hostHeardAt?: number;
  /** The current host said that it left the room, as the host of the epoch this device knows. */
  hostLeft: boolean;
  /** The other host that the current one follows, as it said last. */
  hostFollows?: FollowedHostId;
  isPresent: (playerId: string) => boolean;
  /** When this device first heard the claim. */
  claimedAt: number;
  /** After a takeover: when it was, the ranking it was judged by, and who was here then. */
  takeover?: { at: number; ranking: readonly string[]; present: readonly string[] };
  /** On a host by takeover: the host it replaced, unless that one gave up since. */
  replaced?: string;
  /** On the host: its last absence. */
  absence?: HostAbsence;
}

const epochOf = (state: Pick<PartyRoomState, 'hostEpoch'>): number => state.hostEpoch ?? 0;

const isEpoch = (epoch: unknown): boolean =>
  epoch === undefined ||
  (Number.isSafeInteger(epoch) && Number(epoch) >= 0 && Number(epoch) <= MAX_HOST_EPOCH);

/** Higher ones would end the counting. New rooms start at the clock, in seconds. */
const highestEpoch = (room: PartyRoomState, now: number): number =>
  Math.max(epochOf(room), Math.floor(now / 1000)) + MAX_EPOCH_JUMP;

/** The players in the order in which they should host after `state`'s host. */
export const hostRanking = (state: PartyRoomState): string[] =>
  rankHosts(
    state,
    state.players.filter((p) => p.id !== state.hostId),
  ).map((p) => p.id);

/** Whether this device itself no longer hears the host it knows. */
export function hostIsGone({
  hostLeft,
  hostHeardAt,
  hearing,
  now,
}: Pick<RoomEvidence, 'hostLeft' | 'hostHeardAt' | 'hearing' | 'now'>): boolean {
  if (hostLeft) return true;
  // Hearing nobody at all is this device's own outage.
  if (now - hearing.last >= ARRIVAL_WAIT_MS) return false;
  const wait = hostHeardAt === undefined ? ARRIVAL_WAIT_MS : HOST_TIMEOUT_MS;
  return now - Math.max(hostHeardAt ?? 0, hearing.since) >= wait;
}

/** The backup the host named goes first, if this device was there when the host got lost. */
function waitsForStandby(room: PartyRoomState, claimant: string, seen: RoomEvidence): boolean {
  const standby = chosenStandbyId(room);
  if (!standby || standby === claimant || !seen.isPresent(standby)) return false;
  const wasHere = seen.claimedAt - seen.hearing.since >= HOST_TIMEOUT_MS;
  return wasHere && seen.now - seen.claimedAt < HOST_TIMEOUT_MS;
}

/**
 * Two devices took over from the same host: the better-ranked one hosts. Only at once, or a member
 * could take the room any time later; unless the two could not hear each other then.
 */
function winsTie(room: PartyRoomState, claimant: string, seen: RoomEvidence): boolean {
  if (!seen.takeover) return false;
  const { at, ranking, present } = seen.takeover;
  const isBetter =
    ranking.includes(claimant) && ranking.indexOf(claimant) < ranking.indexOf(room.hostId);
  const wasApart = room.hostId === seen.myId && !present.includes(claimant);
  return isBetter && (wasApart || seen.now - at < HOST_TIMEOUT_MS);
}

/** Whether this device, as host, has to follow the device that says it hosts. */
function mustYield(claimant: string, seen: RoomEvidence): boolean {
  const { absence, replaced, now, claimedAt } = seen;
  if (claimant === replaced) return now - claimedAt >= HAND_BACK_AFTER_MS;
  return (
    absence !== undefined &&
    now - absence.endedAt < RETURN_WINDOW_MS &&
    absence.members.includes(claimant)
  );
}

function judgeTakeover(
  room: PartyRoomState,
  incoming: PartyRoomState,
  seen: RoomEvidence,
): ClaimVerdict {
  const claimant = incoming.hostId;
  const epoch = epochOf(incoming);
  if (epoch > highestEpoch(room, seen.now)) return 'drop';
  // The last state of a device can be sent again after it is gone; its pings cannot.
  if (!seen.isPresent(claimant)) return 'hold';
  const { hostFollows } = seen;
  if (hostFollows?.id === claimant && hostFollows.epoch === epoch) return 'apply';
  if (epoch === epochOf(room) && winsTie(room, claimant, seen)) return 'apply';
  if (room.hostId === seen.myId) return mustYield(claimant, seen) ? 'apply' : 'hold';
  return hostIsGone(seen) && !waitsForStandby(room, claimant, seen) ? 'apply' : 'hold';
}

/**
 * What to do with `incoming`, signed by player `by`, when this device knows the room as `room`
 * (`null`, or without a host, on first contact).
 */
export function judgeRoomState(
  room: PartyRoomState | null,
  incoming: PartyRoomState,
  by: string,
  seen: RoomEvidence,
): ClaimVerdict {
  if (!incoming.hostId || !isEpoch(incoming.hostEpoch)) return 'drop';
  const isHandover = by !== incoming.hostId;
  // First contact: whoever hosts is believed for now. Whether the one who hands over was the host
  // is unknown here, so the new host has to speak for itself.
  if (!room?.hostId) return isHandover ? 'drop' : 'apply';
  if (by !== room.hostId) return isHandover ? 'drop' : judgeTakeover(room, incoming, seen);
  if (!isHandover) return epochOf(incoming) > highestEpoch(room, seen.now) ? 'drop' : 'apply';
  const isMember = incoming.players.some((p) => p.id === incoming.hostId);
  return isMember && epochOf(incoming) === epochOf(room) + 1 ? 'apply' : 'drop';
}
