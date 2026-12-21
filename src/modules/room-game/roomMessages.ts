/**
 * What every room transport knows about a message [ID: MOD-ROOM-GAME-MESSAGES]
 *
 * A leaf file, so the MQTT transport and the WebRTC star can share these without importing
 * each other.
 */

export interface RoomTransport {
  publish(channel: string, msg: unknown): void;
  /** Delivers every message on `channel` (possibly the sender's own); returns unsubscribe. */
  subscribe(channel: string, fn: (msg: unknown) => void): () => void;
}

/** A host-run state message: the only kind a late joiner needs (retained on MQTT). */
export const isStateMessage = (msg: unknown): boolean =>
  typeof msg === 'object' && msg !== null && (msg as { kind?: unknown }).kind === 'state';

/** The `to` address of a message, if it has one. */
export const targetOf = (msg: unknown): string | undefined =>
  typeof msg === 'object' && msg !== null && typeof (msg as { to?: unknown }).to === 'string'
    ? (msg as { to: string }).to
    : undefined;
