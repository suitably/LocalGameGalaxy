/**
 * A party room over the QR-signaled WebRTC star, with the brokers as fallback
 * [ID: MOD-ROOM-GAME-STAR] (ADR-0014)
 *
 * `createStarAwareTransport` wraps a usual transport of a room (BroadcastChannel + MQTT for room
 * games, the party mailbox for the lobby). Nothing changes until `setRoomStar(roomId, …)` names a
 * star for the room:
 *
 * - **Guest with an open link to the host:** publishes and receives over the star only. While
 *   the link is not open (not scanned yet, connection lost) it uses the usual transport.
 * - **Host:** publishes to the star and to the usual transport, and passes messages between the
 *   two (mixed room): a star guest's message goes to the brokers, a broker guest's message to the
 *   star. So a guest outside the Wi-Fi can play in the same room.
 *
 * A room has one star and any number of wrapped transports on it ("views"), each with its own
 * channels. A transport object never changes, because games keep it (`RoomStatePeer`,
 * `useRoomEvents`); only where it sends and listens changes.
 */
import {
  createClientPeerTransport,
  createHostPeerTransport,
  type DisposableRoomTransport,
  type PeerClientLike,
  type PeerHostLike,
} from './peerTransport';
import { createCombinedPeerHost, type CombinedPeerHost } from './combinedPeerHost';
import { isReplayedOnStar, targetOf, type RoomTransport } from './roomMessages';
import { onStarBack } from './starBack';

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
      /** Tells when the link opened or closed (`followRoomStar`); returns unsubscribe. */
      onOpenChange?: (listener: () => void) => () => void;
    };

export interface StarAwareOptions {
  /**
   * False: a linked guest does not hear its own publishes from this transport, because the
   * caller delivers them itself (the lobby's BroadcastChannel). Default true, as the room
   * transport's BroadcastChannel does.
   */
  guestEcho?: boolean;
  /** Which broadcasts a guest that links later gets (last per channel); default `isReplayedOnStar`. */
  retain?: (msg: unknown) => boolean;
}

type Fn = (msg: unknown) => void;

interface Subscription {
  channel: string;
  fn: Fn;
  stopStar?: () => void;
}

interface ActiveStar {
  role: RoomStar['role'];
  transport: DisposableRoomTransport;
  isOpen: () => boolean;
}

/** One wrapped transport of a room. */
class StarView implements RoomTransport {
  readonly subscriptions = new Set<Subscription>();
  /** Channels used here, with the stop function of the host's broker-to-star forwarding. */
  readonly channels = new Map<string, (() => void) | null>();
  /** Last retained broadcast per channel: a host star created later starts with it. */
  readonly lastRetained = new Map<string, unknown>();
  private readonly hub: RoomStarHub;
  private readonly base: RoomTransport;
  readonly brokers: RoomTransport;
  private readonly options: StarAwareOptions;

  constructor(hub: RoomStarHub, base: RoomTransport, brokers: RoomTransport, o: StarAwareOptions) {
    this.hub = hub;
    this.base = base;
    this.brokers = brokers;
    this.options = o;
  }

  retains(msg: unknown): boolean {
    return (this.options.retain ?? isReplayedOnStar)(msg) && targetOf(msg) === undefined;
  }

  publish(channel: string, msg: unknown): void {
    this.touch(channel);
    if (this.retains(msg)) this.lastRetained.set(channel, msg);
    const star = this.hub.star;
    if (star && this.hub.linkedGuest()) {
      star.transport.publish(channel, msg);
      if (this.options.guestEcho !== false) {
        for (const s of [...this.subscriptions]) if (s.channel === channel) s.fn(msg);
      }
      return;
    }
    if (star?.role === 'host') star.transport.publish(channel, msg);
    this.base.publish(channel, msg);
  }

  subscribe(channel: string, fn: Fn): () => void {
    this.touch(channel);
    const subscription: Subscription = { channel, fn };
    // A linked guest hears everything from the host; the same message from a broker is a copy.
    const stopBase = this.base.subscribe(channel, (msg) => {
      if (!this.hub.linkedGuest()) fn(msg);
    });
    this.subscriptions.add(subscription);
    this.attach(subscription);
    return () => {
      stopBase();
      subscription.stopStar?.();
      this.subscriptions.delete(subscription);
    };
  }

  /**
   * A linked guest missed nothing when a broker is back: it hears the host over the star. It may
   * have when its link opens (again), because without a broker nothing reached it before (#2121).
   * The host is told when its connection to the guests is back: they missed what it sent (#2162).
   */
  onBack(listener: () => void): () => void {
    const stopBase = this.base.onBack?.(() => {
      if (!this.hub.linkedGuest()) listener();
    });
    const stopStar = onStarBack((follower) => this.hub.follow(follower), listener);
    return () => {
      stopBase?.();
      stopStar();
    };
  }

  /** Connects this view to the hub's current star. */
  attachAll(): void {
    const star = this.hub.star;
    if (star?.role === 'host') {
      for (const [channel, msg] of this.lastRetained) star.transport.publish(channel, msg);
      for (const channel of this.channels.keys()) this.forwardFromBrokers(channel);
    }
    for (const subscription of this.subscriptions) this.attach(subscription);
  }

  detachAll(): void {
    for (const subscription of this.subscriptions) {
      subscription.stopStar?.();
      subscription.stopStar = undefined;
    }
    for (const [channel, stop] of this.channels) {
      stop?.();
      this.channels.set(channel, null);
    }
  }

  private touch(channel: string): void {
    if (this.channels.has(channel)) return;
    this.channels.set(channel, null);
    this.forwardFromBrokers(channel);
  }

  /** Host only: what a broker guest publishes on `channel` also goes to the star's phones. */
  private forwardFromBrokers(channel: string): void {
    const star = this.hub.star;
    if (star?.role !== 'host' || this.channels.get(channel)) return;
    this.channels.set(
      channel,
      this.brokers.subscribe(channel, (msg) => star.transport.publish(channel, msg)),
    );
  }

  private attach(subscription: Subscription): void {
    subscription.stopStar = this.hub.star?.transport.subscribe(
      subscription.channel,
      subscription.fn,
    );
  }
}

/** The star of one room and the transports that use it. */
class RoomStarHub {
  star: ActiveStar | null = null;
  /** Channels whose latest message the star refused (too large for the link). */
  readonly refused = new Set<string>();
  private readonly views = new Set<StarView>();
  private named: RoomStar | null = null;
  private readonly followers = new Set<(star: RoomStar | null) => void>();
  /** The host's managers while this device hosts the star (`addHost`). */
  private hosts: CombinedPeerHost | null = null;

  addView(base: RoomTransport, brokers: RoomTransport, options: StarAwareOptions): StarView {
    const view = new StarView(this, base, brokers, options);
    this.views.add(view);
    view.attachAll();
    return view;
  }

  linkedGuest(): boolean {
    return this.star?.role === 'guest' && this.star.isOpen();
  }

  /** True while this device reaches the room without a broker. */
  connected(): boolean {
    return this.star?.role === 'host' || this.linkedGuest();
  }

  setStar(star: RoomStar | null): void {
    if (star === this.named) return;
    this.named = star;
    for (const view of this.views) view.detachAll();
    this.star?.transport.dispose();
    this.refused.clear();
    this.star = star && this.open(star);
    for (const view of this.views) view.attachAll();
    for (const follower of [...this.followers]) follower(star);
  }

  /** Calls `follower` with the current star now and with every later one. */
  follow(follower: (star: RoomStar | null) => void): () => void {
    this.followers.add(follower);
    follower(this.named);
    return () => {
      this.followers.delete(follower);
    };
  }

  /**
   * This device hosts the room's star and reaches guests through `manager` (too). The star is
   * created with the first manager and ends when the last one is removed.
   */
  addHost(selfId: string, manager: PeerHostLike): () => void {
    if (!this.hosts) {
      this.hosts = createCombinedPeerHost();
      this.setStar({ role: 'host', manager: this.hosts, selfId });
    }
    const hosts = this.hosts;
    const remove = hosts.add(manager);
    return () => {
      remove();
      if (hosts.size === 0 && this.hosts === hosts) {
        this.hosts = null;
        this.setStar(null);
      }
    };
  }

  private viewOf(channel: string): StarView | undefined {
    return [...this.views].find((view) => view.channels.has(channel));
  }

  private readonly noteSend = (channel: string, ok: boolean): void => {
    if (ok) this.refused.delete(channel);
    else this.refused.add(channel);
  };

  private open(star: RoomStar): ActiveStar {
    if (star.role === 'guest') {
      const { link, selfId, isOpen } = star;
      // Views echo a guest's own publishes themselves, each as it needs.
      const transport = createClientPeerTransport(link, {
        selfId,
        localEcho: false,
        onSendResult: this.noteSend,
      });
      return { role: 'guest', transport, isOpen };
    }
    const { manager, selfId } = star;
    const reachesStarPeer = (to: string) =>
      to === selfId || manager.getConnectedPeers().some((p) => (p.deviceId ?? p.peerId) === to);
    const transport = createHostPeerTransport(manager, {
      selfId,
      relay: true,
      // The usual transport already delivers the host's own publishes to its subscribers.
      localEcho: false,
      onSendResult: this.noteSend,
      retain: (channel, msg) => this.viewOf(channel)?.retains(msg) ?? false,
      onIncoming: (channel, msg) => {
        const to = targetOf(msg);
        if (to === undefined || !reachesStarPeer(to)) {
          this.viewOf(channel)?.brokers.publish(channel, msg);
        }
      },
    });
    return { role: 'host', transport, isOpen: () => true };
  }
}

const hubs = new Map<string, RoomStarHub>();

function hubOf(roomId: string): RoomStarHub {
  let hub = hubs.get(roomId);
  if (!hub) {
    hub = new RoomStarHub();
    hubs.set(roomId, hub);
  }
  return hub;
}

/**
 * `base`: a usual transport of the room; `brokers`: its part that reaches other devices without
 * delivering to this one (the MQTT mailbox alone).
 */
export function createStarAwareTransport(
  roomId: string,
  base: RoomTransport,
  brokers: RoomTransport,
  options: StarAwareOptions = {},
): RoomTransport {
  return hubOf(roomId).addView(base, brokers, options);
}

/**
 * Names the star of a room, or `null` to forget it (guest: left the room or scans again). A guest
 * calls it after answering the host's offer. A host uses `addRoomStarHost` instead.
 */
export function setRoomStar(roomId: string, star: RoomStar | null): void {
  hubOf(roomId).setStar(star);
}

/**
 * The host's side: this device hosts the room's star and reaches guests through `manager`. Several
 * managers can be added (QR handshake from the browser, the host app's listener); they form one
 * star. The returned function removes the manager; the star ends with the last one.
 */
export function addRoomStarHost(roomId: string, selfId: string, manager: PeerHostLike): () => void {
  return hubOf(roomId).addHost(selfId, manager);
}

/** Calls `follower` with the room's star now and whenever another one (or none) is named. */
export function followRoomStar(
  roomId: string,
  follower: (star: RoomStar | null) => void,
): () => void {
  return hubOf(roomId).follow(follower);
}

/** True while this device reaches the room over the star (host of one, or guest with a link). */
export function isRoomStarConnected(roomId: string): boolean {
  return hubs.get(roomId)?.connected() ?? false;
}

/** True while the star's latest message of a channel was too large to be sent (not delivered). */
export function isRoomStarRefusing(roomId: string): boolean {
  return (hubs.get(roomId)?.refused.size ?? 0) > 0;
}
