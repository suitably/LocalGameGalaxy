/**
 * URL roles of the running table [ID: LOGIC-TABLETOP-ROUTE]
 *
 * `role=tv` hosts (table only, or with `seat=N` the host plays that seat on its own device),
 * `role=screen` is a read-only table for a TV, `role=spectator` a seatless phone, `seat=N` a
 * phone controller.
 */
import { findEntry } from '../../../lib/catalog/views';
import { roomKeyFragment } from '../../../modules/sync/roomKeys';

export interface TabletopRoute {
  roomId: string | null;
  gameId: string;
  isLocal: boolean;
  isHost: boolean;
  /** Read-only table on a TV that only shows public data. */
  isScreen: boolean;
  /** Spectators and screens: no seat, never an intent. */
  isSpectator: boolean;
  /** Seat of this device; a host has one only when it plays along. */
  seat: number | null;
}

const parseSeat = (raw: string | null): number | null => {
  if (raw === null || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : null;
};

export function parseTabletopRoute(params: URLSearchParams): TabletopRoute {
  const role = params.get('role');
  const isScreen = role === 'screen';
  const isSpectator = role === 'spectator' || isScreen;
  return {
    roomId: params.get('room'),
    gameId: params.get('gameId') || 'standard-cards',
    isLocal: params.get('local') === '1',
    isHost: role === 'tv',
    isScreen,
    isSpectator,
    seat: isSpectator ? null : parseSeat(params.get('seat')),
  };
}

/** The page that lists a game: the hub for the app's games, the Spieltisch for the user's own. */
export const gameListRoute = (gameId: string): string =>
  findEntry(gameId) ? '/' : '/games/tabletop';

/**
 * Route a TV opens to show the shared table of a room. The room's key is in the fragment, which no
 * web server sees (ADR 0009); without it the TV cannot read the room (#2474).
 */
export function buildScreenRoute(roomId: string, gameId: string, roomKey: string | null): string {
  const q = new URLSearchParams({ room: roomId, gameId, role: 'screen' });
  return `/games/tabletop?${q.toString()}${roomKeyFragment(roomKey)}`;
}

/** The same query with the host's seat set (`null` removes it). */
export function withHostSeat(params: URLSearchParams, seat: number | null): string {
  const next = new URLSearchParams(params);
  if (seat === null) next.delete('seat');
  else next.set('seat', String(seat));
  return next.toString();
}

/**
 * The query of the running table after the room's host changed: the new host shows the shared
 * table (keeping its own seat), the old one gets its seat, or watches without one.
 */
export function rolePageQuery(
  params: URLSearchParams,
  isHost: boolean,
  me?: { slot?: number; spectator?: boolean },
): string {
  const next = new URLSearchParams(params);
  if (isHost) {
    // A TV screen that takes over is one again afterwards.
    if (next.get('role') === 'screen') next.set('screen', '1');
    next.set('role', 'tv');
  } else if (next.get('screen') === '1') {
    next.delete('screen');
    next.delete('seat');
    next.set('role', 'screen');
  } else if (me?.spectator) {
    next.set('role', 'spectator');
    next.delete('seat');
  } else {
    next.delete('role');
    if (parseSeat(next.get('seat')) === null) next.set('seat', String(Math.max(0, me?.slot ?? 0)));
  }
  return next.toString();
}

/** The host's seat in the party roster (its slot), 0 without a party or slot. */
export function hostSeatFromRoster(
  players: ReadonlyArray<{ id: string; slot?: number; spectator?: boolean }> | null | undefined,
  myId: string,
): number {
  const me = players?.find((p) => p.id === myId);
  return me && !me.spectator && typeof me.slot === 'number' && me.slot >= 0 ? me.slot : 0;
}

/** What the table page shows before the table itself. */
export type TableLoadView = 'loading' | 'waiting_for_host' | 'error' | 'table';

/**
 * A device that follows a host (phone, spectator, screen) gets the table from the host's
 * snapshot, so its own failed load (a custom game that exists only on the host) means waiting,
 * not an error (#927). The host and local play have nobody to wait for.
 */
export function tableLoadView({
  route,
  loading,
  failed,
}: {
  route: Pick<TabletopRoute, 'roomId' | 'isHost'>;
  loading: boolean;
  failed: boolean;
}): TableLoadView {
  if (loading) return 'loading';
  if (!failed) return 'table';
  return route.roomId && !route.isHost ? 'waiting_for_host' : 'error';
}
