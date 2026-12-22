/**
 * Which device a room follows as its host [ID: LOGIC-PARTY-HOST-CLAIMS] (ADR-0017)
 *
 * Pure. Judges a room state whose signature and signer are already checked. Only the host states the
 * room, so what is left to decide is a change of the host:
 * - a handover is signed by the current host and counts at once;
 * - a takeover is signed by the device that takes over, which proves nothing about the old host. It
 *   counts only if this device itself stopped hearing the old host. Until then it is held, and
 *   when that lasts, the person decides.
 */
import { chosenStandbyId } from './hostJoin';
import { HOST_TIMEOUT_MS, rankHosts } from './partySession';
import type { PartyRoomState } from './universalPartyManager';

/** A device that never heard the host it knows (it just opened the room) waits only this long. */
const ARRIVAL_WAIT_MS = 10_000;
/** How long a returned host still believes that it was replaced while it was away. */
const RETURN_WINDOW_MS = 60_000;
/** Far above any real one (seconds since 1970), so nobody can end the counting. */
const MAX_HOST_EPOCH = 2 ** 40;

/** `hold`: maybe later, judge it again. `drop`: never. */
export type ClaimVerdict = 'apply' | 'hold' | 'drop';

/** This device's own absence as host: who was in the room when it began. */
interface HostAbsence {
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
  /** The current host said, signed, that it follows another host, or left. */
  hostGaveUp: boolean;
  isPresent: (playerId: string) => boolean;
  /** When this device first heard the claim. */
  claimedAt: number;
  /** After a takeover: when this device followed it, and the ranking it was judged by. */
  followed?: { at: number; ranking: readonly string[] };
  /** On the host: its last absence. */
  absence?: HostAbsence;
}

const epochOf = (state: Pick<PartyRoomState, 'hostEpoch'>): number => state.hostEpoch ?? 0;

const isEpoch = (epoch: unknown): boolean =>
  epoch === undefined ||
  (Number.isSafeInteger(epoch) && Number(epoch) >= 0 && Number(epoch) <= MAX_HOST_EPOCH);

/** The players in the order in which they should host after `state`'s host. */
export const hostRanking = (state: PartyRoomState): string[] =>
  rankHosts(
    state,
    state.players.filter((p) => p.id !== state.hostId),
  ).map((p) => p.id);

/** Whether this device itself no longer hears the host it knows. */
export function hostIsGone({
  hostGaveUp,
  hostHeardAt,
  hearing,
  now,
}: Pick<RoomEvidence, 'hostGaveUp' | 'hostHeardAt' | 'hearing' | 'now'>): boolean {
  if (hostGaveUp) return true;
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

/** Two devices took over at the same time: the better-ranked one wins, but only at once. */
function winsTie(room: PartyRoomState, claimant: string, seen: RoomEvidence): boolean {
  if (!seen.followed || seen.now - seen.followed.at >= HOST_TIMEOUT_MS) return false;
  const rank = (id: string) => seen.followed!.ranking.indexOf(id);
  return rank(claimant) >= 0 && rank(claimant) < rank(room.hostId);
}

function judgeTakeover(
  room: PartyRoomState,
  incoming: PartyRoomState,
  seen: RoomEvidence,
): ClaimVerdict {
  if (epochOf(incoming) < epochOf(room)) return 'drop';
  const claimant = incoming.hostId;
  if (epochOf(incoming) === epochOf(room) && winsTie(room, claimant, seen)) return 'apply';
  if (room.hostId === seen.myId) {
    const { absence, now } = seen;
    const replaced =
      absence !== undefined &&
      now - absence.endedAt < RETURN_WINDOW_MS &&
      absence.members.includes(claimant);
    return replaced && epochOf(incoming) > epochOf(room) ? 'apply' : 'hold';
  }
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
  if (isHandover && !incoming.players.some((p) => p.id === incoming.hostId)) return 'drop';
  // First contact: whoever hosts is believed (trust on first use).
  if (!room?.hostId) return 'apply';
  if (by === room.hostId)
    return !isHandover || epochOf(incoming) > epochOf(room) ? 'apply' : 'drop';
  return isHandover ? 'drop' : judgeTakeover(room, incoming, seen);
}
