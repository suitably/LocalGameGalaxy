/**
 * What a sealed room game supplies and what its devices send [ID: MODULE-ROOM-SEALED-MESSAGES]
 *
 * Types only; the protocol is `sealedRoomPeer.ts`, the boxes are made by `deviceSeals.ts`.
 */
import type { RoomTransport } from '../roomTransport';
import type { HandledIds } from './earlyMoves';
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

/** What one device may see: its own view and, by player id, the views of those it helps. */
export interface DeviceViews<V> {
  view: V;
  help?: Record<string, V>;
  /** Ids of this player's early moves (`earlyMoves.ts`) that the host handled. */
  handled?: readonly string[];
}

export type SealedRoomMessage<A, V> =
  /** Asks the host for the views; proves nothing. `key`: the sender's packed public key. */
  | { kind: 'hello'; from: string; key?: string }
  /** `box` holds `SealedAction`; `action` in clear only where the host cannot seal. */
  | { kind: 'action'; from: string; box?: SealedBox; action?: A; early?: string }
  | {
      kind: 'views';
      from: string;
      rev: number;
      /** The host run (`roomSync.ts`). */
      epoch?: number;
      /** The host's packed public key. */
      hostKey?: string;
      /** For devices the host knows no key of (a TV, a page without WebCrypto). Proves nothing. */
      table: V;
      /** By player id: `SealedViews`, or the views themselves when the host cannot seal. */
      seats: Record<string, { sealed: SealedBox } | { clear: DeviceViews<V> }>;
    }
  /** The host's whole state (`Mirror`) for the device `to` only, in case it has to take over. */
  | { kind: 'mirror'; from: string; to: string; box: SealedBox };

/** In a `views` box. */
export interface SealedViews<V> extends DeviceViews<V> {
  rev: number;
  epoch?: number;
}

/**
 * In an `action` box: `epoch` is the run it is meant for, `id` lets the host take the box only once.
 * `early`: the id of an early move of a new host (`earlyMoves.ts`), sent in more than one box.
 */
export interface SealedAction<A> {
  action: A;
  epoch: number;
  id: string;
  early?: string;
}

/** In a `mirror` box. */
export interface Mirror<S> {
  rev: number;
  epoch?: number;
  state: S;
  /** By player id: the early moves (`earlyMoves.ts`) that `state` contains. */
  handled?: HandledIds;
}

export type SealedMessageOf<K, A, V> = Extract<SealedRoomMessage<A, V>, { kind: K }>;

export interface SealedPeerOptions<S, V> {
  transport: RoomTransport;
  channel: string;
  playerId: string;
  isHost: boolean;
  initialState: S;
  /** Every view this device shows (host: for its own seat or the table). */
  onChange: (view: V, rev: number) => void;
  /** Host only: called after each applied action and after taking over (persistence). */
  onState?: (state: S, handled: HandledIds) => void;
  /** With a restored `initialState`: the ids of the early moves it contains. */
  initialHandled?: HandledIds;
  supported?: boolean;
  /**
   * This device's lasting key pair, the one the room knows it by (`deviceSealKeys`). Without it the
   * room takes the device for a stranger, so leaving it out has to be said: `undefined`, e.g. for a
   * screen that only watches.
   */
  keyPair: Promise<CryptoKeyPair | null> | undefined;
  /** A device announced this key for a player; the party decides whether it counts. */
  onKey?: (id: string, key: string) => void;
  /** A TV that is no player: shows the public table, unproven, and announces no key. */
  watchOnly?: boolean;
}
