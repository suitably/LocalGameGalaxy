/**
 * Pure roster rules for the party lobby [ID: LOGIC-PARTY-ROSTER]
 *
 * No storage, timers or transport — `UniversalPartyManager` does the I/O and calls these.
 */
import { ensureUniquePlayerName } from '../../../lib/disambiguateName';
import { PIECE_ORDER, piecePalette, pieceColorForSlot } from '../../../lib/themeTokens';
import { isHostJoin } from './hostJoin';
import type { PartyPlayer, PartyRoomState, PlayerHelpers } from './universalPartyManager';

export const PLAYER_COLORS: readonly string[] = PIECE_ORDER.map((c) => piecePalette[c]);

export const colorForSlot = (index: number): string => pieceColorForSlot(index);

/**
 * Avatar colour of a player: the one of their seat, which the host gives out once per player.
 * `avatarColor` is what a device picked before it knew the room (always the first colour for a
 * guest), so it only counts until the seat is known. Watchers have no seat and no colour.
 */
export const playerColor = (p: PartyPlayer): string | undefined => {
  if (p.spectator) return undefined;
  return p.slot === undefined ? p.avatarColor : colorForSlot(p.slot);
};

/** Sets `isHost` from the resolved host; without a known host the players' own flags stay. */
export function markHost(players: PartyPlayer[], hostId: string): PartyPlayer[] {
  return players.map((p) => ({ ...p, isHost: p.id === hostId || Boolean(p.isHost && !hostId) }));
}

/** Last change of a player's entry (join, rename or score); older records fall back to `joinedAt`. */
export const changedAt = (p: PartyPlayer): number => p.updatedAt ?? p.joinedAt ?? 0;

/** A player is gone when they left (or were removed) after their last join or rename. */
export const hasLeft = (player: PartyPlayer, left: Record<string, number> = {}): boolean =>
  (left[player.id] ?? -1) >= changedAt(player);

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
 * Removes a player from the room and records the departure, so a late ping from before it does not
 * add them back. Used for leaving and kicking.
 */
export function removePlayer(state: PartyRoomState, playerId: string, now: number): PartyRoomState {
  return {
    ...state,
    players: state.players.filter((p) => p.id !== playerId),
    left: {
      ...state.left,
      [playerId]: Math.max(state.left?.[playerId] ?? 0, now),
    },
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
    const hostLibrary = hostJoin && player.hostLibrary === true ? true : undefined;
    if (changedAt(player) <= changedAt(known) || unchanged) {
      if (hostJoin === known.hostJoin && hostLibrary === known.hostLibrary) return null;
      const updated = [...state.players];
      updated[index] = { ...known, hostJoin, hostLibrary };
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
      hostLibrary,
      updatedAt: changedAt(player),
    };
    return { ...state, players, updatedAt: now };
  }
  const name = ensureUniquePlayerName(player.name, state.players, player.id);
  // A ping speaks for the player only: seat, score and host are the host's word.
  const added = { ...player, name, isHost: false, score: 0, slot: undefined };
  return { ...state, players: [...state.players, added], updatedAt: now };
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
