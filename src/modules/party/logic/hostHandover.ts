/**
 * Host handover between two host-capable devices [ID: LOGIC-PARTY-HOST-HANDOVER] (ADR-0015)
 *
 * A room has one active host. A device that could host too (it runs the host app and announces
 * its listener's join data as `hostJoin`) is a standby host. The host hands the room over by
 * publishing the state with the new `hostId` and a higher `hostEpoch` — the same rule a takeover
 * uses — so every device, old host included, learns it from one message. What each device then
 * has to do with its connections is `hostChangeFor`.
 */
import { isRoomDiceGame } from '../../../lib/catalog/partyTypes';
import { isHostJoin } from './hostJoin';
import { markHost } from './partyRoster';
import type { PartyPlayer, PartyRoomState } from './universalPartyManager';

/** Players that could take the room: they announce a listener and are not the host. */
export function standbyHosts(state: PartyRoomState): PartyPlayer[] {
  return state.players.filter((p) => p.id !== state.hostId && isHostJoin(p.hostJoin));
}

/**
 * The state after `fromId` hands the room to `targetId`, or null: only the host can hand over,
 * and only to a player in the room. A target without `hostJoin` is allowed (a browser host on a
 * room that runs over the brokers).
 */
export function handOverHost(
  state: PartyRoomState,
  fromId: string,
  targetId: string,
  now: number,
): PartyRoomState | null {
  if (state.hostId !== fromId || targetId === fromId) return null;
  if (!state.players.some((p) => p.id === targetId)) return null;
  return {
    ...state,
    hostId: targetId,
    hostEpoch: (state.hostEpoch ?? 0) + 1,
    players: markHost(state.players, targetId),
    updatedAt: now,
  };
}

/**
 * Room games whose new host continues from its own copy once it opens the game again, though not
 * from the page that is open: whether the running game is lost is open.
 */
// game-list-ok
const MAY_CONTINUE: readonly string[] = ['garticphone', 'guessart', 'storyteller'];

/**
 * The name of the host that took over after the old one was lost while a game ran, or null: the
 * note to show is about the game running now. `gameHostId` is the device that runs the shown
 * game, which may differ from the lost lobby host. The room dice games are left out: their new
 * host goes on from its own copy of the game (`usePartyRoomGame`). `mayContinue` is set for the
 * games in `MAY_CONTINUE`.
 */
export function lostHostNotice(
  state: Pick<
    PartyRoomState,
    'status' | 'statusAt' | 'activeGame' | 'hostId' | 'players' | 'lostHost'
  >,
  gameHostId?: string,
): { name: string; mayContinue: boolean } | null {
  const lost = state.lostHost;
  if (!lost || state.status !== 'in_game' || lost.game !== (state.statusAt ?? 0)) return null;
  if (isRoomDiceGame(state.activeGame)) return null;
  if (gameHostId && gameHostId !== lost.id) return null;
  const host = state.players.find((p) => p.id === state.hostId);
  if (!host) return null;
  return { name: host.name, mayContinue: MAY_CONTINUE.includes(state.activeGame ?? '') };
}

export type HostChange =
  /** Same host as before, or no host known yet. */
  | { kind: 'none' }
  /** This device is the host now: open its side of the star. */
  | { kind: 'became-host' }
  /** Another device hosts now and can be reached directly with `join`: connect to it. */
  | { kind: 'relink'; join: string; stoppedHosting: boolean }
  /** Another device hosts now and announces no listener: only the brokers reach it. */
  | { kind: 'no-direct-host'; stoppedHosting: boolean };

/**
 * What a device has to do when the room state arrives: compare the host it knew
 * (`previousHostId`, null before the first state) with the state's host.
 */
export function hostChangeFor(
  previousHostId: string | null,
  state: Pick<PartyRoomState, 'hostId' | 'players'>,
  myId: string,
): HostChange {
  if (!state.hostId || state.hostId === previousHostId) return { kind: 'none' };
  if (state.hostId === myId) return { kind: 'became-host' };
  const stoppedHosting = previousHostId === myId;
  const join = state.players.find((p) => p.id === state.hostId)?.hostJoin;
  return isHostJoin(join)
    ? { kind: 'relink', join, stoppedHosting }
    : { kind: 'no-direct-host', stoppedHosting };
}
