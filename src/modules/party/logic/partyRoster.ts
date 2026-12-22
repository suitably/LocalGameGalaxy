/**
 * Pure roster rules for the party lobby [ID: LOGIC-PARTY-ROSTER]
 *
 * No storage, timers or transport — `UniversalPartyManager` does the I/O and calls these.
 */
import { ensureUniquePlayerName } from '../../../lib/disambiguateName';
import { PIECE_ORDER, piecePalette, pieceColorForSlot } from '../../../lib/themeTokens';
import { isHostJoin } from './hostJoin';
import type {
  PartyPlayer,
  PartyRoomState,
  PlayerHelpers,
  StandbyChoice,
} from './universalPartyManager';

export const PLAYER_COLORS: readonly string[] = PIECE_ORDER.map((c) => piecePalette[c]);

export const colorForSlot = (index: number): string => pieceColorForSlot(index);

/**
 * Who is host: the host of the higher `hostEpoch` (a takeover); otherwise the room creator on
 * this device; otherwise the first known hint — incoming hostId, our hostId, an incoming player
 * flagged isHost, one of ours flagged isHost.
 */
export function resolveHostId({
  isRoomCreator,
  myId,
  incoming,
  current,
}: {
  isRoomCreator: boolean;
  myId: string;
  incoming: Pick<PartyRoomState, 'hostId' | 'players' | 'hostEpoch'>;
  current?: Pick<PartyRoomState, 'hostId' | 'players' | 'hostEpoch'> | null;
}): string {
  // A takeover (higher epoch) beats everything, also this device's own creator claim.
  const incomingEpoch = incoming.hostEpoch ?? 0;
  const currentEpoch = current?.hostEpoch ?? 0;
  if (incoming.hostId && incomingEpoch > currentEpoch) return incoming.hostId;
  if (current?.hostId && currentEpoch > incomingEpoch) return current.hostId;
  if (isRoomCreator) return myId;
  return (
    incoming.hostId ||
    current?.hostId ||
    incoming.players.find((p) => p.isHost)?.id ||
    current?.players.find((p) => p.isHost)?.id ||
    ''
  );
}

/** Sets `isHost` from the resolved host; without a known host the players' own flags stay. */
export function markHost(players: PartyPlayer[], hostId: string): PartyPlayer[] {
  return players.map((p) => ({ ...p, isHost: p.id === hostId || Boolean(p.isHost && !hostId) }));
}

/** Last change of a player's entry (join, rename or score); older records fall back to `joinedAt`. */
export const changedAt = (p: PartyPlayer): number => p.updatedAt ?? p.joinedAt ?? 0;

/** Departures of both states; the later one wins per player. */
function mergeDepartures(
  a: Record<string, number> = {},
  b: Record<string, number> = {},
): Record<string, number> {
  const merged = { ...a };
  for (const [id, at] of Object.entries(b)) merged[id] = Math.max(merged[id] ?? 0, at);
  return merged;
}

/** A player is gone when they left (or were removed) after their last join or rename. */
export const hasLeft = (player: PartyPlayer, left: Record<string, number> = {}): boolean =>
  (left[player.id] ?? -1) >= changedAt(player);

/**
 * Union of both rosters by id. The newer copy of a player wins (so a rename is not undone by a
 * stale state) with its score, so a reset spreads (#1175): whoever writes a score also sets
 * `updatedAt`. A known slot is kept when the winning copy has none (only the host assigns
 * slots). Players in `left` are dropped.
 */
export function mergeRoster(
  local: PartyPlayer[],
  incoming: PartyPlayer[],
  left: Record<string, number> = {},
): PartyPlayer[] {
  const merged = new Map<string, PartyPlayer>(local.map((p) => [p.id, p]));
  for (const p of incoming) {
    const existing = merged.get(p.id);
    const winner = existing && changedAt(existing) > changedAt(p) ? existing : p;
    merged.set(p.id, {
      ...winner,
      score: winner.score || 0,
      // A spectator has no seat; otherwise a known slot survives a copy without one.
      slot: winner.spectator ? undefined : (winner.slot ?? p.slot ?? existing?.slot),
    });
  }
  return Array.from(merged.values()).filter((p) => !hasLeft(p, left));
}

/**
 * Gives every player a stable slot (0, 1, 2 …): kept once assigned, new players get the
 * lowest free one in join order. The slot is the player's seat in tabletop games, so it must
 * not depend on the roster order, which differs between devices. Run by the host only.
 */
export function assignSlots(players: PartyPlayer[]): PartyPlayer[] {
  const taken = new Set<number>();
  const keep = new Set<string>();
  const seated = players.filter((p) => !p.spectator);
  for (const p of seated) {
    if (typeof p.slot === 'number' && p.slot >= 0 && !taken.has(p.slot)) {
      taken.add(p.slot);
      keep.add(p.id);
    }
  }
  if (keep.size === seated.length) {
    return players.map((p) =>
      p.spectator && p.slot !== undefined ? { ...p, slot: undefined } : p,
    );
  }
  let next = 0;
  const byJoin = [...seated].sort((a, b) => a.joinedAt - b.joinedAt);
  const slots = new Map<string, number>();
  for (const p of byJoin) {
    if (keep.has(p.id)) continue;
    while (taken.has(next)) next++;
    taken.add(next);
    slots.set(p.id, next);
  }
  return players.map((p) => {
    if (p.spectator) return p.slot === undefined ? p : { ...p, slot: undefined };
    return slots.has(p.id) ? { ...p, slot: slots.get(p.id) } : p;
  });
}

/** A player's seat in party games: the host-assigned slot, else the roster position. */
export function seatOf(players: PartyPlayer[], playerId: string): number {
  const index = players.findIndex((p) => p.id === playerId);
  const slot = players[index]?.slot;
  return typeof slot === 'number' ? slot : Math.max(0, index);
}

/** Players who take part in a game: everyone except spectators. */
export const seatedPlayers = (players: PartyPlayer[]): PartyPlayer[] =>
  players.filter((p) => !p.spectator);

/** Whether this player watches table games instead of taking a seat. */
export const isSpectatorPlayer = (players: PartyPlayer[], playerId: string): boolean =>
  Boolean(players.find((p) => p.id === playerId)?.spectator);

/**
 * The standby choice after a merge. The newer one wins, because copies from guests may carry an
 * older one. The host only knows its own: a newer one from elsewhere is wrong, and the host's goes
 * above it, so the others follow the host again with its next state.
 */
function mergeStandby(
  current: PartyRoomState,
  incoming: PartyRoomState,
  isHost: boolean,
): StandbyChoice | undefined {
  const own = current.standby;
  if (!incoming.standby || incoming.standby.at <= (own?.at ?? 0)) return own;
  if (!isHost) return incoming.standby;
  const mine = own ?? { id: null, epoch: current.hostEpoch ?? 0 };
  return { ...mine, at: incoming.standby.at + 1 };
}

/**
 * Room state after receiving `incoming` from another device. `current` is our state for the
 * same room, or `null` if we have none (then the incoming roster is taken as is).
 */
export function mergeIncomingState(
  current: PartyRoomState | null,
  incoming: PartyRoomState,
  { myId, isRoomCreator, now }: { myId: string; isRoomCreator: boolean; now: number },
): PartyRoomState {
  const hostId = resolveHostId({ isRoomCreator, myId, incoming, current });
  const hostEpoch = Math.max(incoming.hostEpoch ?? 0, current?.hostEpoch ?? 0);

  if (!current) {
    const players = incoming.players.filter((p) => !hasLeft(p, incoming.left));
    return { ...incoming, hostId, hostEpoch, players: markHost(players, hostId) };
  }
  const left = mergeDepartures(current.left, incoming.left);
  // A late copy of an older state must not undo a newer launch or return to the lobby.
  const game =
    (current.statusAt ?? 0) > (incoming.statusAt ?? 0)
      ? {
          status: current.status,
          statusAt: current.statusAt,
          activeGame: current.activeGame,
          gameId: current.gameId,
          tabletopGameId: current.tabletopGameId,
        }
      : {};
  return {
    ...incoming,
    ...game,
    // A room stays a Stammtisch: a copy from a device that does not know it yet keeps the name.
    stammtisch: incoming.stammtisch ?? current.stammtisch,
    // Likewise the note that a game was lost with its host (it names the game it belongs to).
    lostHost: incoming.lostHost ?? current.lostHost,
    standby: mergeStandby(current, incoming, hostId === myId && current.hostId === myId),
    hostId,
    hostEpoch,
    left,
    players: markHost(mergeRoster(current.players, incoming.players, left), hostId),
    updatedAt: now,
  };
}

/**
 * Removes a player from the room and records the departure, so devices that still list the
 * player drop them on the next merge instead of adding them back. Used for leaving and kicking.
 */
export function removePlayer(state: PartyRoomState, playerId: string, now: number): PartyRoomState {
  return {
    ...state,
    players: state.players.filter((p) => p.id !== playerId),
    left: mergeDepartures(state.left, { [playerId]: now }),
    updatedAt: now,
  };
}

/**
 * Adds a player announced by a presence ping, or takes their newer name; `null` if nothing
 * changes. A ping from before the player left does not bring them back.
 */
export function addPresencePlayer(
  state: PartyRoomState,
  player: PartyPlayer,
  now: number,
): PartyRoomState | null {
  if (hasLeft(player, state.left)) return null;
  const index = state.players.findIndex((p) => p.id === player.id);
  if (index >= 0) {
    const known = state.players[index];
    const unchanged =
      player.name === known.name &&
      Boolean(player.spectator) === Boolean(known.spectator) &&
      player.helpers === known.helpers;
    // Whether a device could host changes without a rename; it is taken from every ping.
    const hostJoin = isHostJoin(player.hostJoin) ? player.hostJoin : undefined;
    if (changedAt(player) <= changedAt(known) || unchanged) {
      if (hostJoin === known.hostJoin) return null;
      const updated = [...state.players];
      updated[index] = { ...known, hostJoin };
      return { ...state, players: updated, updatedAt: now };
    }
    const players = [...state.players];
    const name = ensureUniquePlayerName(player.name, state.players, player.id);
    players[index] = {
      ...known,
      name,
      spectator: player.spectator,
      helpers: player.helpers,
      slot: player.spectator ? undefined : known.slot,
      hostJoin,
      updatedAt: changedAt(player),
    };
    return { ...state, players, updatedAt: now };
  }
  const name = ensureUniquePlayerName(player.name, state.players, player.id);
  return { ...state, players: [...state.players, { ...player, name }], updatedAt: now };
}

/** Roster when this device creates (or re-creates) the party as host. */
export function upsertHost(
  players: PartyPlayer[],
  { hostId, name, now }: { hostId: string; name: string; now: number },
): { players: PartyPlayer[]; host: PartyPlayer } {
  const uniqueName = ensureUniquePlayerName(name || 'Host', players, hostId);
  const host: PartyPlayer = {
    id: hostId,
    name: uniqueName,
    avatarColor: PLAYER_COLORS[0],
    isHost: true,
    score: 0,
    joinedAt: now,
    updatedAt: now,
  };
  const index = players.findIndex((p) => p.id === hostId);
  if (index < 0) return { players: [host, ...players], host };
  const next = [...players];
  next[index] = { ...next[index], name: uniqueName, isHost: true, updatedAt: now };
  return { players: next, host: next[index] };
}

/** Roster when this device joins (or renames itself); keeps slot colour and score of a returning player. */
export function upsertJoiningPlayer(
  players: PartyPlayer[],
  {
    playerId,
    name,
    isHost,
    spectator,
    helpers,
    now,
  }: {
    playerId: string;
    name: string;
    isHost: boolean;
    spectator?: boolean;
    /** `undefined` keeps the known grant, `null` removes it. */
    helpers?: PlayerHelpers | null;
    now: number;
  },
): { players: PartyPlayer[]; player: PartyPlayer } {
  const index = players.findIndex((p) => p.id === playerId);
  const known = index >= 0 ? players[index] : null;
  // A rename keeps the role unless the caller picks one.
  const watching = spectator ?? known?.spectator;
  const grant = helpers === undefined ? known?.helpers : (helpers ?? undefined);
  const player: PartyPlayer = {
    id: playerId,
    name: ensureUniquePlayerName(name || 'Spieler', players, playerId),
    avatarColor: colorForSlot(index >= 0 ? index : players.length),
    isHost,
    score: known?.score ?? 0,
    // A rename keeps the join time (slot order); `updatedAt` marks the newer copy.
    joinedAt: known?.joinedAt ?? now,
    updatedAt: now,
    slot: watching ? undefined : known?.slot,
    ...(watching ? { spectator: true } : {}),
    ...(grant ? { helpers: grant } : {}),
  };
  const next = [...players];
  if (index >= 0) next[index] = player;
  else next.push(player);
  return { players: next, player };
}

/** A seated player of a party room as games see them (#647 S3). */
export interface RoomPlayer {
  id: string;
  name: string;
  seat: number;
  isHost: boolean;
  /** Who may play for this player (`logic/partyHelp.ts`). */
  helpers?: PlayerHelpers;
}

/** Everyone in the room, watchers included (for choosing a helper). */
export function roomMembersOf(
  state: PartyRoomState | null,
  isPresent: (playerId: string) => boolean = () => true,
): { id: string; name: string }[] {
  if (!state) return [];
  return state.players
    .filter((p) => !state.stammtisch || isPresent(p.id))
    .map(({ id, name }) => ({ id, name }));
}

/** Seated players in seat order; spectators are left out. */
export function roomPlayersOf(
  state: PartyRoomState | null,
  isPresent: (playerId: string) => boolean = () => true,
): RoomPlayer[] {
  if (!state) return [];
  // In a Stammtisch the roster keeps every member; only those here now take part.
  const here = (p: PartyPlayer) => !state.stammtisch || isPresent(p.id);
  return seatedPlayers(state.players)
    .filter(here)
    .map((p) => ({
      id: p.id,
      name: p.name,
      seat: seatOf(state.players, p.id),
      isHost: p.id === state.hostId,
      ...(p.helpers ? { helpers: p.helpers } : {}),
    }))
    .sort((a, b) => a.seat - b.seat);
}
