/**
 * What a sealed room game supplies and what its devices send [ID: MODULE-ROOM-SEALED-MESSAGES]
 *
 * Types only; the protocol is `sealedRoomPeer.ts`.
 */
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
}

export type SealedRoomMessage<A, V> =
  | { kind: 'hello'; from: string; key?: JsonWebKey }
  | { kind: 'action'; from: string; action: A }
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
}

export type SealedMessageOf<K, A, V> = Extract<SealedRoomMessage<A, V>, { kind: K }>;
