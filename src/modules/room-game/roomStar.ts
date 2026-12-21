/**
 * A party room over the QR-signaled WebRTC star, with the brokers as fallback
 * [ID: MOD-ROOM-GAME-STAR] (ADR-0014)
 *
 * `createStarAwareTransport` wraps a room's usual transport (BroadcastChannel + MQTT). Nothing
 * changes until `setRoomStar(roomId, …)` names a star for the room:
 *
 * - **Guest with an open link to the host:** publishes and receives over the star only. While
 *   the link is not open (not scanned yet, connection lost) it uses the usual transport.
 * - **Host:** publishes to the star and to the usual transport, and passes messages between the
 *   two (mixed room): a star guest's message goes to the brokers, a broker guest's message to the
 *   star. So a guest outside the Wi-Fi can play in the same room.
 *
 * The transport object of a room never changes, because games keep it (`RoomStatePeer`,
 * `useRoomEvents`); only where it sends and listens changes.
 */
import {
  createClientPeerTransport,
  createHostPeerTransport,
  type DisposableRoomTransport,
  type PeerClientLike,
  type PeerHostLike,
} from './peerTransport';
import { isStateMessage, targetOf, type RoomTransport } from './roomMessages';

export type RoomStar =
  | { role: 'host'; manager: PeerHostLike; selfId: string }
  | {
      role: 'guest';
      link: PeerClientLike;
      selfId: string;
      /**
       * Whether the link to the host is open right now. Name the star as soon as the guest has
       * answered the offer, before the link opens: the host sends the current state the moment
       * it opens, and only a star that is already named hears it.
       */
      isOpen: () => boolean;
    };

interface Subscription {
  channel: string;
  fn: (msg: unknown) => void;
  stopStar?: () => void;
}

class StarAwareTransport implements RoomTransport {
  private star: {
    role: RoomStar['role'];
    transport: DisposableRoomTransport;
    isOpen: () => boolean;
  } | null = null;
  private readonly subscriptions = new Set<Subscription>();
  /** Channels this device uses, with the stop function of the host's broker-to-star forwarding. */
  private readonly channels = new Map<string, (() => void) | null>();
  /** Last state this device published per channel: a host star created later starts with it. */
  private readonly lastState = new Map<string, unknown>();
  private readonly base: RoomTransport;
  private readonly brokers: RoomTransport;

  constructor(base: RoomTransport, brokers: RoomTransport) {
    this.base = base;
    this.brokers = brokers;
  }

  publish(channel: string, msg: unknown): void {
    this.touch(channel);
    if (isStateMessage(msg) && targetOf(msg) === undefined) this.lastState.set(channel, msg);
    if (this.linkedGuest()) {
      this.star?.transport.publish(channel, msg);
      return;
    }
    if (this.star?.role === 'host') this.star.transport.publish(channel, msg);
    this.base.publish(channel, msg);
  }

  subscribe(channel: string, fn: (msg: unknown) => void): () => void {
    this.touch(channel);
    const subscription: Subscription = { channel, fn };
    // A linked guest hears everything from the host; the same message from a broker is a copy.
    const stopBase = this.base.subscribe(channel, (msg) => {
      if (!this.linkedGuest()) fn(msg);
    });
    this.subscriptions.add(subscription);
    this.attach(subscription);
    return () => {
      stopBase();
      subscription.stopStar?.();
      this.subscriptions.delete(subscription);
    };
  }

  setStar(star: RoomStar | null): void {
    this.detachStar();
    if (!star) return;
    if (star.role === 'guest') {
      const transport = createClientPeerTransport(star.link, { selfId: star.selfId });
      this.star = { role: 'guest', transport, isOpen: star.isOpen };
    } else {
      const { manager, selfId } = star;
      const transport = createHostPeerTransport(manager, {
        selfId,
        relay: true,
        // The usual transport already delivers the host's own publishes to its subscribers.
        localEcho: false,
        onIncoming: (channel, msg) => {
          const to = targetOf(msg);
          const staysOnStar =
            to !== undefined &&
            (to === selfId ||
              manager.getConnectedPeers().some((p) => (p.deviceId ?? p.peerId) === to));
          if (!staysOnStar) this.brokers.publish(channel, msg);
        },
      });
      this.star = { role: 'host', transport, isOpen: () => true };
      for (const [channel, msg] of this.lastState) transport.publish(channel, msg);
      for (const channel of this.channels.keys()) this.forwardFromBrokers(channel);
    }
    for (const subscription of this.subscriptions) this.attach(subscription);
  }

  private linkedGuest(): boolean {
    return this.star?.role === 'guest' && this.star.isOpen();
  }

  private touch(channel: string): void {
    if (this.channels.has(channel)) return;
    this.channels.set(channel, null);
    this.forwardFromBrokers(channel);
  }

  /** Host only: what a broker guest publishes on `channel` also goes to the star's phones. */
  private forwardFromBrokers(channel: string): void {
    const star = this.star;
    if (star?.role !== 'host' || this.channels.get(channel)) return;
    this.channels.set(
      channel,
      this.brokers.subscribe(channel, (msg) => star.transport.publish(channel, msg)),
    );
  }

  private attach(subscription: Subscription): void {
    subscription.stopStar = this.star?.transport.subscribe(subscription.channel, subscription.fn);
  }

  private detachStar(): void {
    for (const subscription of this.subscriptions) {
      subscription.stopStar?.();
      subscription.stopStar = undefined;
    }
    for (const [channel, stop] of this.channels) {
      stop?.();
      this.channels.set(channel, null);
    }
    this.star?.transport.dispose();
    this.star = null;
  }
}

const transports = new Map<string, StarAwareTransport>();
/** Stars named before the room's transport was first asked for. */
const pendingStars = new Map<string, RoomStar>();

/** `base`: the room's usual transport; `brokers`: the MQTT mailbox alone (no BroadcastChannel). */
export function createStarAwareTransport(
  roomId: string,
  base: RoomTransport,
  brokers: RoomTransport,
): RoomTransport {
  const transport = new StarAwareTransport(base, brokers);
  transports.set(roomId, transport);
  const pending = pendingStars.get(roomId);
  if (pending) transport.setStar(pending);
  return transport;
}

/**
 * Names the star of a room, or `null` to forget it (guest: left the room or scans again; host:
 * room closed). A guest calls it after answering the host's offer, the host when it starts
 * accepting QR guests.
 */
export function setRoomStar(roomId: string, star: RoomStar | null): void {
  if (star) pendingStars.set(roomId, star);
  else pendingStars.delete(roomId);
  transports.get(roomId)?.setStar(star);
}
