/**
 * Party session rules: room state on create/join and host takeover [ID: LOGIC-PARTY-SESSION]
 *
 * Pure — `UniversalPartyManager` is the adapter that adds storage, timers and transport (#467 S2).
 *
 * Host takeover: every device sends a presence ping every 3 s. When the host has not been heard
 * for `HOST_TIMEOUT_MS` (tab closed, device gone) or left the roster, the live player with the
 * lowest seat takes over and raises `hostEpoch`. The higher epoch always wins a merge, so an old
 * host that comes back steps down instead of splitting the room.
 *
 * A silent host only counts when this device still hears another player who kept pinging well
 * after the host stopped: a phone that drops off the network (e.g. Wi-Fi to mobile data) stops
 * hearing everyone at once, and must not make itself host of a room the others still play in. So in a room of just the host and one guest, a silent host is never
 * replaced; a host that left the roster is.
 */
import { markHost, seatOf, upsertHost, upsertJoiningPlayer } from './partyRoster';
import { chosenStandbyId, isHostJoin } from './hostJoin';
import type { PartyPlayer, PartyRoomState, PlayerHelpers } from './universalPartyManager';

export const HOST_TIMEOUT_MS = 20_000;
/** Longer than this without any message from the room means this device was cut off. */
export const HEARING_GAP_MS = 8_000;
/** A player not heard for this long counts as away (Stammtisch: not dealt into the next game). */
export const AWAY_AFTER_MS = 15_000;

/**
 * Since when this device hears the room without a gap, after a message at `now`. Everyone pings
 * every 3 s, so a longer silence was this device's own outage (e.g. Wi-Fi to mobile data): what
 * was missed then says nothing about the host, and right after reconnecting the host's next ping
 * may simply arrive later than another player's.
 */
export function hearingSince(previous: number, lastHeard: number, now: number): number {
  return now - lastHeard > HEARING_GAP_MS ? now : previous;
}

/** The `hostEpoch` a new room starts with. */
const newEpoch = (now: number): number => Math.floor(now / 1000);

/** State after this device creates (or re-opens) its room as host. */
export function createdState(
  roomId: string,
  hostId: string,
  hostName: string,
  previous: Pick<
    PartyRoomState,
    | 'status'
    | 'activeGame'
    | 'players'
    | 'hostEpoch'
    | 'statusAt'
    | 'gameId'
    | 'tabletopGameId'
    | 'left'
    | 'stammtisch'
    | 'lostHost'
    | 'standby'
  > | null,
  now: number,
): { state: PartyRoomState; host: PartyPlayer } {
  const { players, host } = upsertHost(previous?.players ?? [], { hostId, name: hostName, now });
  // A reload keeps the running room: when its status changed, which game runs, who left and the
  // Stammtisch name; dropping them would let stale guest states win merges or re-add departures.
  const kept: Partial<PartyRoomState> = {};
  if (previous?.statusAt !== undefined) kept.statusAt = previous.statusAt;
  if (previous?.gameId !== undefined) kept.gameId = previous.gameId;
  if (previous?.tabletopGameId !== undefined) kept.tabletopGameId = previous.tabletopGameId;
  if (previous?.left !== undefined) kept.left = previous.left;
  if (previous?.stammtisch !== undefined) kept.stammtisch = previous.stammtisch;
  if (previous?.lostHost !== undefined) kept.lostHost = previous.lostHost;
  if (previous?.standby !== undefined) kept.standby = previous.standby;
  return {
    host,
    state: {
      roomId,
      hostId,
      // From the clock, so that a recording from an earlier room with this code is always lower.
      hostEpoch: previous?.hostEpoch ?? newEpoch(now),
      status: previous?.status || 'lobby',
      activeGame: previous?.activeGame || null,
      ...kept,
      players,
      updatedAt: now,
    },
  };
}

/** State after this device joins (or renames itself in) a room; `known` is the last state seen. */
export function joinedState(
  roomId: string,
  { myId, name, spectator, isRoomCreator, helpers }: JoinOptions,
  known: PartyRoomState | null,
  now: number,
): { state: PartyRoomState; player: PartyPlayer } {
  const hostId = known?.hostId || (isRoomCreator ? myId : '');
  const base: PartyRoomState =
    known && known.roomId === roomId
      ? known
      : { roomId, hostId, status: 'lobby', activeGame: null, players: [], updatedAt: now };
  const { players, player } = upsertJoiningPlayer(base.players, {
    playerId: myId,
    name,
    isHost: isRoomCreator || hostId === myId,
    spectator,
    helpers,
    now,
  });
  const hostEpoch = base.hostEpoch ?? (hostId === myId ? newEpoch(now) : undefined);
  return { player, state: { ...base, players, hostId, hostEpoch, updatedAt: now } };
}

interface JoinOptions {
  myId: string;
  name: string;
  spectator?: boolean;
  isRoomCreator: boolean;
  /** New help grant; `undefined` keeps the known one, `null` removes it. */
  helpers?: PlayerHelpers | null;
}

/**
 * Whether this device should take over as host: the host is gone (not in the roster, or silent
 * for `HOST_TIMEOUT_MS` while another player is still heard) and this device is the live player
 * with the lowest seat. `seenAt` gives
 * a player's last presence ping (or when this device started listening, if none yet).
 */
export function shouldTakeOverHost(
  state: PartyRoomState,
  myId: string,
  seenAt: (playerId: string) => number,
  now: number,
): boolean {
  // No host known yet (just joined, no state received): that is not a missing host.
  if (!state.hostId || state.hostId === myId) return false;
  if (!state.players.some((p) => p.id === myId)) return false;
  const alive = (id: string) => id === myId || now - seenAt(id) < HOST_TIMEOUT_MS;
  const host = state.players.find((p) => p.id === state.hostId);
  if (host && alive(host.id)) return false;
  // The host is silent. That counts only if another player kept pinging well after the host
  // stopped; if everyone went quiet at about the same time, this device is the one cut off.
  const heardOther =
    host !== undefined &&
    state.players.some(
      (p) =>
        p.id !== myId &&
        p.id !== host.id &&
        alive(p.id) &&
        seenAt(p.id) - seenAt(host.id) > HEARING_GAP_MS,
    );
  // In a Stammtisch, being alone is normal (members come on different days): no other player
  // needs to be heard before this device takes over a silent host.
  if (host && !heardOther && !state.stammtisch) return false;
  const candidates = state.players.filter((p) => p.id !== state.hostId && alive(p.id));
  return rankHosts(state, candidates)[0]?.id === myId;
}

/**
 * `candidates` in the order in which they should host, the same on every device: the standby the
 * host chose first (only it holds a game with secrets), then seated players before spectators, then by
 * seat and id. In a room whose host uses a room listener, devices with one go before those without
 * (standby hosts, ADR-0015): the others may not reach anybody else. Elsewhere that would only let a
 * device put itself first, because it says so about itself (ADR-0017).
 */
export function rankHosts(
  state: Parameters<typeof chosenStandbyId>[0],
  candidates: PartyPlayer[],
): PartyPlayer[] {
  const { players, hostId } = state;
  const usesListener = isHostJoin(players.find((p) => p.id === hostId)?.hostJoin);
  const chosen = chosenStandbyId(state);
  const rank = (p: PartyPlayer) =>
    p.id === chosen
      ? -1
      : (usesListener && !isHostJoin(p.hostJoin) ? 2 : 0) + (p.spectator ? 1 : 0);
  return [...candidates].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      seatOf(players, a.id) - seatOf(players, b.id) ||
      a.id.localeCompare(b.id),
  );
}

/**
 * This device becomes host with a higher epoch than the one it replaces. The old host did not
 * hand over, so a game that is running is noted as lost with it (`lostHostNotice`), unless this
 * device can go on from a mirror of it (`gameContinues`).
 */
export function takeOverHost(
  state: PartyRoomState,
  myId: string,
  now: number,
  gameContinues = false,
): PartyRoomState {
  return {
    ...state,
    hostId: myId,
    hostEpoch: (state.hostEpoch ?? 0) + 1,
    players: markHost(state.players, myId),
    ...(state.status === 'in_game' && !gameContinues
      ? { lostHost: { id: state.hostId, game: state.statusAt ?? 0 } }
      : {}),
    updatedAt: now,
  };
}
