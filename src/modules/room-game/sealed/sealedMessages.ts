/**
 * What a sealed room game supplies and what its devices send [ID: MODULE-ROOM-SEALED-MESSAGES]
 *
 * The protocol is `sealedRoomPeer.ts`.
 */
import type { RoomTransport } from '../roomTransport';
import type { SealChannel } from './sealChannel';
import type { SealedBox } from './sealCrypto';

/** What a game supplies: its rules and what each player (or the table, `null`) may see. */
export interface SealedGame<S, A, V> {
  reducer: (state: S, action: A) => S;
  /** Host-side rule; `hostId` is the device running the game. */
  allows: (state: S, action: A, from: string, hostId: string) => boolean;
  /** Player ids in seat order. */
  playerIds: (state: S) => string[];
  /** The view of one seat, or of the table (`null`: devices without a seat). */
  viewFor: (state: S, seat: number | null) => V;
  /**
   * Players who let someone see their view: helper id by helped player id. Each helper then also
   * gets the helped player's view, sealed for the helper's device.
   */
  helpersOf?: (state: S) => Record<string, string>;
}

export interface SealedPeerOptions<S, V> {
  transport: RoomTransport;
  channel: string;
  playerId: string;
  isHost: boolean;
  initialState: S;
  /** Every view this device shows (host: for its own seat or the table). */
  onChange: (view: V, rev: number) => void;
  /** Host only: called after each applied action and after taking over (persistence). */
  onState?: (state: S, handled: readonly string[]) => void;
  /** With a restored `initialState`: the ids of the early moves it contains. */
  initialHandled?: readonly string[];
  supported?: boolean;
  /**
   * This device's lasting key pair, the one the room knows it by (`deviceSealKeys`). Without it no
   * mirror can be opened, so leaving it out has to be said: `undefined`, e.g. for a pure observer.
   */
  keyPair: Promise<CryptoKeyPair | null> | undefined;
}

export type SealedRoomMessage<A, V> =
  | { kind: 'hello'; from: string; key?: JsonWebKey }
  /** `id`: an early move of a new host (`earlyMoves.ts`), which may arrive more than once. */
  | { kind: 'action'; from: string; action: A; id?: string }
  | {
      kind: 'views';
      from: string;
      rev: number;
      /** The host run (`roomSync.ts`); absent from older clients. */
      epoch?: number;
      hostKey?: JsonWebKey;
      table: V;
      /** By player id: sealed, or the view itself when sealing is unavailable. */
      seats: Record<string, { sealed: SealedBox } | { clear: V }>;
      /** By helped player id: that player's view for the helper `by` (no box: key missing). */
      help?: Record<string, { by: string; sealed?: SealedBox; clear?: V }>;
      /** Ids of the early moves this host handled; absent from app versions without them. */
      handled?: readonly string[];
    }
  /** The host's whole state (`Mirror`) for the device `to` only, in case it has to take over. */
  | { kind: 'mirror'; from: string; to: string; box: SealedBox };

/**
 * What a mirror's box holds. Everything that decides whether it is used is inside: the key pair is
 * the same in every game and both directions, so an old or returned box must not pass for a new one.
 */
export interface Mirror<S> {
  from: string;
  to: string;
  channel: string;
  rev: number;
  epoch?: number;
  state: S;
  /** Ids of the early moves (`earlyMoves.ts`) that `state` contains. */
  handled?: readonly string[];
}

export type SealedMessageOf<K, A, V> = Extract<SealedRoomMessage<A, V>, { kind: K }>;

/** What `playerId` sees of `state`: its seat if it has one, else the table. */
export function seatView<S, A, V>(game: SealedGame<S, A, V>, state: S, playerId: string): V {
  const seat = game.playerIds(state).indexOf(playerId);
  return game.viewFor(state, seat >= 0 ? seat : null);
}

/** A device whose id has a seat waits for its own view instead of showing the table. */
function isSeated<A, V>(msg: SealedMessageOf<'views', A, V>, playerId: string): boolean {
  if (Object.hasOwn(msg.seats, playerId)) return true;
  const players = (msg.table as { players?: { id: string }[] } | null)?.players;
  return Array.isArray(players) && players.some((p) => p.id === playerId);
}

/** What this device shows of the host's views, or null: its box is missing or cannot be opened. */
export async function openView<A, V>(
  msg: SealedMessageOf<'views', A, V>,
  playerId: string,
  channel: SealChannel,
): Promise<V | null> {
  const mine = msg.seats[playerId];
  if (!mine) return isSeated(msg, playerId) ? null : msg.table;
  return 'clear' in mine ? mine.clear : channel.openFromHost<V>(mine.sealed);
}
