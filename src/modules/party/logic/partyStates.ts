/**
 * What a device does with a whole room state it accepted [ID: LOGIC-PARTY-STATES] (ADR-0017)
 *
 * Pure. Only the host states the room, so nothing is merged: its state replaces the known one.
 */
import { canonicalJson } from '../../room-game/sealed';
import { changedAt, hasLeft, markHost } from './partyRoster';
import type { PartyRoomState } from './universalPartyManager';

/**
 * Whether a room state has the fields that every screen reads. Its signature says who wrote it, not
 * that it is one, and a claim to host is shown to the user before anybody believes it.
 */
export function isRoomState(value: PartyRoomState): boolean {
  const { hostId, left, players, stammtisch, updatedAt } = value;
  return (
    typeof hostId === 'string' &&
    typeof updatedAt === 'number' &&
    (stammtisch === undefined || typeof stammtisch === 'string') &&
    (left === undefined || (typeof left === 'object' && left !== null)) &&
    Array.isArray(players) &&
    players.every((p) => typeof p?.id === 'string' && typeof p.name === 'string')
  );
}

/**
 * Room state after the host's word `incoming` (ADR-0017 §3): it replaces what this device knew. Only
 * the own entry stays while the host does not have its last change yet.
 */
export function adoptState(
  current: PartyRoomState | null,
  incoming: PartyRoomState,
  myId: string,
): PartyRoomState {
  const { hostId } = incoming;
  const mine = current?.players.find((p) => p.id === myId);
  const theirs = incoming.players.find((p) => p.id === myId);
  const isPending =
    mine !== undefined &&
    !hasLeft(mine, incoming.left) &&
    changedAt(mine) > (theirs ? changedAt(theirs) : -1);
  if (!isPending) return { ...incoming, players: markHost(incoming.players, hostId) };
  // Seat, score and whether it could host (the named backup, `chosenStandbyId`) are the host's word,
  // also while it does not know this player's new name.
  const own = {
    ...mine,
    score: theirs?.score ?? 0,
    slot: mine.spectator ? undefined : theirs?.slot,
    hostJoin: theirs?.hostJoin,
    hostLibrary: theirs?.hostLibrary,
  };
  const players = theirs
    ? incoming.players.map((p) => (p.id === myId ? own : p))
    : [...incoming.players, own];
  return { ...incoming, players: markHost(players, hostId) };
}

/**
 * The state with no time in the future. A device that becomes host clears them, or whoever hosted
 * for a moment could leave a time behind that no later change outdates.
 */
export function withoutFutureTimes(state: PartyRoomState, now: number): PartyRoomState {
  const past = (at: number) => Math.min(at, now);
  const { statusAt, left, players } = state;
  return {
    ...state,
    ...(statusAt === undefined ? {} : { statusAt: past(statusAt) }),
    ...(left
      ? { left: Object.fromEntries(Object.entries(left).map(([id, at]) => [id, past(at)])) }
      : {}),
    players: players.map((p) => ({
      ...p,
      joinedAt: past(p.joinedAt),
      ...(p.updatedAt === undefined ? {} : { updatedAt: past(p.updatedAt) }),
    })),
    updatedAt: past(state.updatedAt),
  };
}

/** When a host writes a new state: later than its last one, also if its clock was set back. */
export const nextUpdate = (state: PartyRoomState, now: number): number =>
  Math.max(now, state.updatedAt + 1);

/**
 * Two pages of one device both host the room: above 0 if `mine` is the state that counts. Both times
 * come from the same clock. Pages that wrote at the same moment agree on one by its content.
 */
export function compareOwnStates(mine: PartyRoomState, theirs: PartyRoomState): number {
  const byTime =
    (mine.hostEpoch ?? 0) - (theirs.hostEpoch ?? 0) || mine.updatedAt - theirs.updatedAt;
  if (byTime !== 0) return byTime;
  const [a, b] = [canonicalJson(mine), canonicalJson(theirs)];
  if (a === b) return 0;
  return a > b ? 1 : -1;
}
