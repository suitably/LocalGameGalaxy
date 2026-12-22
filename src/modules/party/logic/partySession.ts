/**
 * Party session rules: room state on create/join and host takeover [ID: LOGIC-PARTY-SESSION]
 *
 * Pure — `UniversalPartyManager` is the adapter that adds storage, timers and transport (#467 S2).
 *
 * Who takes over from a lost host, and whom the others follow, is decided in `hostWatch.ts` and
 * `hostClaims.ts` (ADR-0017).
 */
import { markHost, seatOf, upsertHost, upsertJoiningPlayer } from './partyRoster';
import { nextUpdate } from './partyStates';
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
      // Somebody else may have hosted it before.
      players: markHost(players, hostId),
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
  return {
    player,
    state: { ...base, players, hostId, hostEpoch, updatedAt: known ? nextUpdate(known, now) : now },
  };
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
    replaces: { id: state.hostId, epoch: state.hostEpoch ?? 0 },
    players: markHost(state.players, myId),
    ...(state.status === 'in_game' && !gameContinues
      ? { lostHost: { id: state.hostId, game: state.statusAt ?? 0 } }
      : {}),
    updatedAt: now,
  };
}
