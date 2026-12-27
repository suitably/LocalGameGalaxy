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
  /**
   * Calls back when this device can be reached again after an outage, in which it missed what is not
   * retained: a broker is back, a guest's link to the star's host has opened, or the host reaches
   * the star's guests again. Returns unsubscribe. Missing on transports that do not know.
   */
  onBack?(listener: () => void): () => void;
}

/** Subscribes to `channel` and to the end of an outage (`onBack`); returns one unsubscribe. */
export function followChannel<T>(
  { transport, channel }: { transport: RoomTransport; channel: string },
  fn: (msg: T) => void,
  onBack: () => void,
): () => void {
  const stopListening = transport.subscribe(channel, (msg) => fn(msg as T));
  const stopBack = transport.onBack?.(onBack);
  return () => {
    stopListening();
    stopBack?.();
  };
}

/** A host-run state message: the only kind a late joiner needs (retained on MQTT). */
export const isStateMessage = (msg: unknown): boolean =>
  typeof msg === 'object' && msg !== null && (msg as { kind?: unknown }).kind === 'state';

/**
 * What the star's host repeats to a guest that connects later: the last state, or the last views of
 * a sealed game. Without them a guest that follows to a new host shows the old host's last view
 * until the next move. Not for MQTT, where a retained message outlives the game.
 */
export const isReplayedOnStar = (msg: unknown): boolean =>
  isStateMessage(msg) ||
  (typeof msg === 'object' && msg !== null && (msg as { kind?: unknown }).kind === 'views');

/** The one device a message is addressed to; none without a `to` or with `to: 'all'`. */
export const targetOf = (msg: unknown): string | undefined => {
  if (typeof msg !== 'object' || msg === null) return undefined;
  const { to } = msg as { to?: unknown };
  return typeof to === 'string' && to !== 'all' ? to : undefined;
};

/**
 * For a room without internet: a message of which only the sender's newest per name counts, so the
 * others get it after the outage (`newestOf` of the MQTT mailbox). Moves and live events are `null`.
 * A guest that has a view does not ask again, so losing the last one would leave it behind.
 */
export const newestOfRoom = (msg: unknown): string | null => {
  if (typeof msg !== 'object' || msg === null) return null;
  const { kind, from } = msg as { kind?: unknown; from?: unknown };
  if (kind !== 'views' && kind !== 'mirror') return null;
  return JSON.stringify([kind, from, targetOf(msg)]);
};
