/**
 * An MQTT mailbox that also uses the room's WebRTC star [ID: MOD-ROOM-GAME-STAR-MAILBOX]
 *
 * For code that syncs through `useMultiChannelSync` / `MultiChannelSyncCoordinator` with its own
 * mailbox (party lobby, tabletop). The result has the mailbox's `publish` / `subscribe` and
 * `onBack`; while the room has no QR-signaled star it only passes through, so topics and payloads on the brokers stay
 * as they are. With a star (`setRoomStar`, ADR-0014) a linked guest uses the star only and the
 * host uses both and passes messages between star guests and broker guests.
 */
import type { SyncMailbox } from '../sync';
import type { RoomTransport } from './roomMessages';
import { createStarAwareTransport } from './roomStar';

/** Tells after an outage, as `RoomTransport.onBack` does. */
type BrokerMailbox<T> = SyncMailbox<T> & { onBack?: (listener: () => void) => () => void };

export interface StarAwareMailbox<T> extends SyncMailbox<T> {
  /**
   * Calls back when this device can be reached on `channelId` again after an outage, in which it
   * missed what is not retained: a broker is back, a guest's link to the host has opened, or the
   * host reaches the star's guests again.
   */
  onBack(channelId: string, listener: () => void): () => void;
}

export interface StarAwareMailboxOptions<T> {
  mailbox: BrokerMailbox<T>;
  /** The party room a channel belongs to. */
  roomOf: (channelId: string) => string;
  /** Guards what arrives over the star, which is untyped on the wire. */
  isMessage: (msg: unknown) => msg is T;
  /** Which broadcasts a guest that links later gets (last per channel); default none. */
  retain?: (msg: T) => boolean;
}

export function createStarAwareMailbox<T>({
  mailbox,
  roomOf,
  isMessage,
  retain,
}: StarAwareMailboxOptions<T>): StarAwareMailbox<T> {
  const brokers: RoomTransport = {
    publish(channel, msg) {
      if (!isMessage(msg)) return;
      mailbox.publish(channel, msg).catch((err) => {
        console.warn('[StarAwareMailbox] MQTT publish failed:', err);
      });
    },
    subscribe: (channel, fn) => mailbox.subscribe(channel, (payload) => fn(payload)),
    onBack: (listener) => mailbox.onBack?.(listener) ?? (() => undefined),
  };
  const transports = new Map<string, RoomTransport>();
  const transportOf = (channelId: string): RoomTransport => {
    let transport = transports.get(channelId);
    if (!transport) {
      transport = createStarAwareTransport(roomOf(channelId), brokers, brokers, {
        // The coordinator's BroadcastChannel already delivers a device's own messages.
        guestEcho: false,
        retain: (msg) => isMessage(msg) && (retain?.(msg) ?? false),
      });
      transports.set(channelId, transport);
    }
    return transport;
  };

  return {
    publish(channelId, payload) {
      transportOf(channelId).publish(channelId, payload);
      return Promise.resolve(true);
    },
    subscribe(channelId, listener) {
      return transportOf(channelId).subscribe(channelId, (msg) => {
        if (isMessage(msg)) void listener(msg, channelId, Date.now());
      });
    },
    onBack: (channelId, listener) => transportOf(channelId).onBack?.(listener) ?? (() => undefined),
  };
}
