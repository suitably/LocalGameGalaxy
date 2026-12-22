/**
 * Which device a room follows as its host [ID: LOGIC-PARTY-HOST-CLAIMS] (ADR-0017 §4)
 *
 * Pure. Judges a room state that its signer has said just now (`signingKeys.ts`). Only the host states
 * the room, so what is left to decide is a change of the host:
 * - a handover is signed by the current host and counts at once;
 * - a takeover is signed by the device that takes over, which proves nothing about the old host. It
 *   counts only if this device itself stopped hearing the old host say that it hosts, or the old
 *   host follows it. Until then it is held, and when that lasts, the person decides.
 */
import { chosenStandbyId } from './hostJoin';
import { seatOf } from './partyRoster';
import { HOST_TIMEOUT_MS } from './partySession';
import type { PartyRoomState } from './universalPartyManager';

/** Hearing nobody at all for this long is this device's own outage, and says nothing about others. */
const OWN_OUTAGE_MS = 10_000;
/**
 * A host that was away for this long believes that it was replaced. Shorter than the 20 s after which
 * the others replace it, so that an outage in between does not leave two hosts.
 */
export const HOST_AWAY_MS = 15_000;
/** How long a returned host still believes it. */
const RETURN_WINDOW_MS = 60_000;
/** Within this time after its return a host has heard its backup, if that one is here. */
const BACKUP_SPEAKS_WITHIN_MS = 5000;
/** Two takeovers from the same host are settled only this long after the first one. */
const TIE_WINDOW_MS = 20_000;
/** Changes of the host a device may have missed. */
const MAX_EPOCH_JUMP = 1000;
/** Leaves room to count on, also after a person followed a very high one. */
const MAX_HOST_EPOCH = 2 ** 52;

/** `hold`: maybe later, or when the person says so. `drop`: never. */
export type ClaimVerdict = 'apply' | 'hold' | 'drop';

/** A device as host of one epoch. */
export interface HostTerm {
  id: string;
  epoch: number;
}

/** On a host: its own last absence. */
export interface HostAbsence {
  length: number;
  endedAt: number;
  /** Who was in the room when it began. */
  members: readonly string[];
}

/** What this device observed itself. */
export interface RoomEvidence {
  myId: string;
  now: number;
  /** Since when it hears the room without an outage of its own, and when it last heard anybody. */
  hearing: { since: number; last: number };
  /** When the current host last said that it hosts; unset if never. */
  hostHeardAt?: number;
  /** When the current host left the room as the host of the epoch this device knows. */
  hostLeftAt?: number;
  /** The other host that the current one follows, as it said last. */
  hostFollows?: HostTerm;
  isPresent: (playerId: string) => boolean;
  /** The last takeover here: when, from whom, and the order that settles a second one. */
  takeover?: { at: number; from: HostTerm; order: readonly string[] };
  /** On a host by takeover: the replaced host, if this device has to give the room back now. */
  handBackTo?: string;
  absence?: HostAbsence;
}

export const termOf = (state: Pick<PartyRoomState, 'hostId' | 'hostEpoch'>): HostTerm => ({
  id: state.hostId,
  epoch: state.hostEpoch ?? 0,
});

export const isSameTerm = (a: HostTerm | undefined, b: HostTerm | undefined): boolean =>
  a !== undefined && a.id === b?.id && a.epoch === b.epoch;

const isEpoch = (epoch: unknown): boolean =>
  epoch === undefined ||
  (Number.isSafeInteger(epoch) && Number(epoch) >= 0 && Number(epoch) <= MAX_HOST_EPOCH);

/** Higher ones count only if a person follows them. New rooms start at the clock, in seconds. */
const isWithinReach = (incoming: PartyRoomState, room: PartyRoomState, now: number): boolean =>
  termOf(incoming).epoch <= Math.max(termOf(room).epoch, Math.floor(now / 1000)) + MAX_EPOCH_JUMP;

/**
 * Who wins when several devices replaced the host of `room`: the backup it named, then the seats
 * it assigned. Nothing a device says about itself counts.
 */
export function takeoverOrder(room: PartyRoomState): string[] {
  const backup = chosenStandbyId(room);
  const rank = (id: string, isWatching: boolean) => {
    if (id === backup) return -1;
    return seatOf(room.players, id) + (isWatching ? room.players.length + 1000 : 0);
  };
  return room.players
    .filter((p) => p.id !== room.hostId)
    .map((p) => ({ id: p.id, rank: rank(p.id, Boolean(p.spectator)) }))
    .sort((a, b) => a.rank - b.rank || (a.id < b.id ? -1 : 1))
    .map((p) => p.id);
}

/** For how long this device has not heard the host it knows, not counting its own outages. */
export const hostSilence = ({
  hostHeardAt,
  hearing,
  now,
}: Pick<RoomEvidence, 'hostHeardAt' | 'hearing' | 'now'>): number =>
  now - Math.max(hostHeardAt ?? 0, hearing.since);

/** On a guest: whether the host is gone, for a claim by this device. */
function isGoneFor(room: PartyRoomState, claimant: string, seen: RoomEvidence): boolean {
  const { hostLeftAt, now, hearing } = seen;
  const backup = chosenStandbyId(room);
  const goesFirst = !backup || backup === claimant || !seen.isPresent(backup);
  if (hostLeftAt !== undefined) return goesFirst || now - hostLeftAt >= HOST_TIMEOUT_MS;
  if (now - hearing.last >= OWN_OUTAGE_MS) return false;
  return hostSilence(seen) >= (goesFirst ? HOST_TIMEOUT_MS : 2 * HOST_TIMEOUT_MS);
}

/** On the host: whether it was replaced while it was away, by this device. */
function wasReplacedBy(claimant: string, room: PartyRoomState, seen: RoomEvidence): boolean {
  const { absence, now } = seen;
  if (!absence || now - absence.endedAt >= RETURN_WINDOW_MS) return false;
  if (absence.length < HOST_AWAY_MS || !absence.members.includes(claimant)) return false;
  const backup = chosenStandbyId(room);
  if (!backup || backup === claimant || absence.length >= HOST_AWAY_MS + HOST_TIMEOUT_MS)
    return true;
  return !seen.isPresent(backup) && now - absence.endedAt >= BACKUP_SPEAKS_WITHIN_MS;
}

/** Another device replaced the same host as the current one did, and goes before it. */
function winsTie(room: PartyRoomState, incoming: PartyRoomState, seen: RoomEvidence): boolean {
  const { takeover, now } = seen;
  if (!takeover || now - takeover.at >= TIE_WINDOW_MS) return false;
  if (!isSameTerm(takeover.from, incoming.replaces)) return false;
  const [theirs, known] = [incoming, room].map((s) => takeover.order.indexOf(s.hostId));
  return theirs >= 0 && (known < 0 || theirs < known);
}

function judgeTakeover(
  room: PartyRoomState,
  incoming: PartyRoomState,
  seen: RoomEvidence,
): ClaimVerdict {
  const claimant = incoming.hostId;
  if (!isWithinReach(incoming, room, seen.now)) return 'hold';
  // The last state of a device can be sent again after it is gone; its pings cannot.
  if (!seen.isPresent(claimant)) return 'hold';
  if (isSameTerm(seen.hostFollows, termOf(incoming))) return 'apply';
  if (winsTie(room, incoming, seen)) return 'apply';
  if (room.hostId === seen.myId) {
    const yields = claimant === seen.handBackTo || wasReplacedBy(claimant, room, seen);
    return yields ? 'apply' : 'hold';
  }
  const wasHere = room.players.some((p) => p.id === claimant);
  return wasHere && isGoneFor(room, claimant, seen) ? 'apply' : 'hold';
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
  if (!isHandover) return isWithinReach(incoming, room, seen.now) ? 'apply' : 'drop';
  const isMember = incoming.players.some((p) => p.id === incoming.hostId);
  return isMember && termOf(incoming).epoch === termOf(room).epoch + 1 ? 'apply' : 'drop';
}

/**
 * Two devices follow each other, because their messages crossed: whether this one has to host again.
 * It was followed as `mine`, and follows the other as host of `theirs`.
 */
export function hostsAgain(
  mine: HostTerm,
  theirs: HostTerm,
  takeover: RoomEvidence['takeover'],
): boolean {
  if (mine.epoch !== theirs.epoch) return mine.epoch > theirs.epoch;
  const [a, b] = [mine, theirs].map(({ id }) => takeover?.order.indexOf(id) ?? -1);
  return a >= 0 && b >= 0 ? a < b : mine.id < theirs.id;
}
