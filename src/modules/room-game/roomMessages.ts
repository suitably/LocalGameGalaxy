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

/** The one device a message is addressed to; none without a `to` or with `to: 'all'`. */
export const targetOf = (msg: unknown): string | undefined => {
  if (typeof msg !== 'object' || msg === null) return undefined;
  const { to } = msg as { to?: unknown };
  return typeof to === 'string' && to !== 'all' ? to : undefined;
};
