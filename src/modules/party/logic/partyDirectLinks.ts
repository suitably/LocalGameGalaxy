/**
 * A party room's connections through the host device's room listener
 * [ID: LOGIC-PARTY-DIRECT-LINKS] (ADR-0014 path A)
 *
 * One per device, kept outside React like the QR-signaled links (`partyQrLinks.ts`):
 * `PartyDirectHost` on a host whose paired server or app runs a listener, `PartyDirectGuest` on a
 * guest that opened an invite link with join data. Both join the room's star, so lobby and games
 * use the connection while it is open and the connection services otherwise.
 *
 * The guest keeps the join data in session storage: after a reload it reconnects without the
 * link. Leaving the party forgets it.
 */
import {
  DirectClientLink,
  type DirectClientState,
} from '../../../lib/webrtc/directLink/directClientLink';
import {
  ListenerHostLink,
  type ListenerHostState,
  type SocketLike,
} from '../../../lib/webrtc/directLink/listenerHostLink';
import {
  formatDirectJoin,
  parseDirectJoin,
  type DirectJoin,
} from '../../../lib/webrtc/logic/directJoin';
import type { PeerConnectionFactory } from '../../../lib/webrtc/qrLink/peerConnectionLike';
import { fetchRoomListener } from '../../../lib/companion/roomListenerApi';
import type { RoomListenerAccess } from '../../../lib/companion/roomListenerJoin';
import { sessionStorageSafe, STORAGE_PREFIXES } from '../../../lib/storage';
import { addRoomStarHost, isRoomStarConnected, setRoomStar } from '../../room-game';
import { getRoomKey } from '../../sync';
import { admitDirectHello, createDirectHello } from './partyDirectHello';
import { SnapshotStore, type StoreListener } from './snapshotStore';

type FindListener = () => Promise<RoomListenerAccess | null>;

export interface PartyDirectHostSnapshot {
  /** `open`: the host page is connected to its listener. */
  state: ListenerHostState;
  /** Guests connected through the listener right now. */
  guests: number;
}

export class PartyDirectHost extends SnapshotStore<PartyDirectHostSnapshot> {
  readonly roomId: string;
  private currentJoin: DirectJoin;
  private isDisposed = false;
  private readonly link: ListenerHostLink;
  private readonly leaveStar: () => void;

  constructor(
    roomId: string,
    selfId: string,
    access: RoomListenerAccess,
    createSocket: ((url: string) => SocketLike) | undefined = access.createSocket,
    findListener: FindListener = fetchRoomListener,
  ) {
    super({ state: 'idle', guests: 0 });
    this.roomId = roomId;
    this.currentJoin = access.join;
    const link = new ListenerHostLink({
      controlUrl: access.controlUrl,
      createSocket,
      // The Android app's listener always has the same address.
      findControlUrl: access.createSocket ? undefined : () => this.findAgain(findListener),
      // The key is read per guest: it may arrive after the host opened the room.
      admit: (hello) => admitDirectHello(hello, roomId, getRoomKey(roomId)),
    });
    this.link = link;
    link.onState((state) => this.set({ ...this.getSnapshot(), state }));
    link.on('peer', () =>
      this.set({ ...this.getSnapshot(), guests: link.getConnectedPeers().length }),
    );
    this.leaveStar = addRoomStarHost(roomId, selfId, link);
    link.start();
  }

  /** What goes into the invite link. */
  get join(): DirectJoin {
    return this.currentJoin;
  }

  /** The listener or its server restarted: it has a new control URL, maybe also new addresses. */
  private async findAgain(findListener: FindListener): Promise<string | null> {
    const access = await findListener();
    if (!access || access.createSocket || this.isDisposed) return null;
    if (formatDirectJoin(access.join) !== formatDirectJoin(this.currentJoin)) {
      this.currentJoin = access.join;
      changed();
    }
    return access.controlUrl;
  }

  dispose(): void {
    this.isDisposed = true;
    this.leaveStar();
    this.link.dispose();
  }
}

export interface PartyDirectGuestSnapshot {
  state: DirectClientState;
  /** Failed attempts since the connection was last open. */
  failures: number;
  /** True once this connection was open. */
  everOpen: boolean;
}

export class PartyDirectGuest extends SnapshotStore<PartyDirectGuestSnapshot> {
  readonly roomId: string;
  private link: DirectClientLink | null = null;
  private disposed = false;

  constructor(
    roomId: string,
    selfId: string,
    join: DirectJoin,
    createPeer?: PeerConnectionFactory,
  ) {
    super({ state: 'connecting', failures: 0, everOpen: false });
    this.roomId = roomId;
    void createDirectHello(roomId, selfId, getRoomKey(roomId)).then((hello) => {
      if (this.disposed) return;
      const link = new DirectClientLink({ join, hello, createPeer });
      this.link = link;
      link.onState((state) =>
        this.set({ state, failures: link.failures, everOpen: link.everOpen }),
      );
      // Named before the link opens, so the state the host sends on open is heard.
      setRoomStar(roomId, {
        role: 'guest',
        link,
        selfId,
        isOpen: () => link.state === 'open',
        onOpenChange: (listener) => link.onState(listener),
      });
      link.start();
    });
  }

  dispose(): void {
    this.disposed = true;
    if (!this.link) return;
    this.link.close();
    setRoomStar(this.roomId, null);
  }
}

let host: PartyDirectHost | null = null;
let guest: PartyDirectGuest | null = null;
const changeListeners = new Set<StoreListener>();
const changed = () => [...changeListeners].forEach((listener) => listener());

/** Tells when this device's host or guest object is created or dropped, or the host's join data changed. */
export function subscribePartyDirectLinks(listener: StoreListener): () => void {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

/** The host side for `roomId`; created on first use, replaces the one of another room. */
export function openPartyDirectHost(
  roomId: string,
  selfId: string,
  access: RoomListenerAccess,
  createSocket?: (url: string) => SocketLike,
  findListener?: FindListener,
): PartyDirectHost {
  if (host?.roomId !== roomId) {
    host?.dispose();
    host = new PartyDirectHost(roomId, selfId, access, createSocket, findListener);
    changed();
  }
  return host;
}

const joinKey = (roomId: string): string => `${STORAGE_PREFIXES.PARTY_DIRECT_JOIN}${roomId}`;

/** The join data this device used for `roomId` in this tab, or null. */
export const recallPartyDirectJoin = (roomId: string): DirectJoin | null =>
  parseDirectJoin(sessionStorageSafe.get(joinKey(roomId)));

/**
 * True when this device is, or is about to be, connected to the host over the room's star: a game
 * with its own connection waits for the star instead of using a tracker right away.
 */
export const expectsPartyStar = (roomId: string): boolean =>
  isRoomStarConnected(roomId) || recallPartyDirectJoin(roomId) !== null;

/**
 * Connects to the listener named by `join` and remembers the join data for a reload. An earlier
 * connection of this device is dropped (also the way to follow the host to another listener).
 */
export function startPartyDirectGuest(
  roomId: string,
  selfId: string,
  join: DirectJoin,
  createPeer?: PeerConnectionFactory,
): PartyDirectGuest {
  guest?.dispose();
  const value = formatDirectJoin(join);
  if (value) sessionStorageSafe.set(joinKey(roomId), value);
  guest = new PartyDirectGuest(roomId, selfId, join, createPeer);
  changed();
  return guest;
}

/** Rooms for which the host's server was already asked in this page. */
const askedAsHost = new Set<string>();

/**
 * Takes up this device's listener connection for `roomId` again, on every page of the room (the
 * lobby, a game) and after a reload: a guest with remembered join data reconnects, a host asks
 * its paired server for a listener. Does nothing where a connection exists or cannot exist.
 */
export function resumePartyDirectLinks(
  roomId: string,
  selfId: string,
  isHost: boolean,
  findListener: FindListener = fetchRoomListener,
): void {
  if (typeof RTCPeerConnection === 'undefined') return;
  if (!isHost) {
    const join = guest?.roomId === roomId ? null : recallPartyDirectJoin(roomId);
    if (join) startPartyDirectGuest(roomId, selfId, join);
    return;
  }
  if (host?.roomId === roomId || askedAsHost.has(roomId)) return;
  askedAsHost.add(roomId);
  void findListener().then((access) => {
    if (access && host?.roomId !== roomId) openPartyDirectHost(roomId, selfId, access);
    // Without a listener the next page of the room may ask again (the server may start later).
    if (!access) askedAsHost.delete(roomId);
  });
}

export const currentPartyDirectHost = (roomId: string): PartyDirectHost | null =>
  host?.roomId === roomId ? host : null;

export const currentPartyDirectGuest = (roomId: string): PartyDirectGuest | null =>
  guest?.roomId === roomId ? guest : null;

/** Ends this device's host side (it stopped hosting); guests of its listener are let go. */
export function dropPartyDirectHost(): void {
  if (!host) return;
  askedAsHost.delete(host.roomId);
  host.dispose();
  host = null;
  changed();
}

/** Ends this device's guest connection and forgets its join data (the host changed). */
export function dropPartyDirectGuest(): void {
  if (!guest) return;
  sessionStorageSafe.remove(joinKey(guest.roomId));
  guest.dispose();
  guest = null;
  changed();
}

/** Ends this device's listener connections and forgets the join data (leaving the party). */
export function closePartyDirectLinks(): void {
  if (guest) sessionStorageSafe.remove(joinKey(guest.roomId));
  askedAsHost.clear();
  if (!host && !guest) return;
  host?.dispose();
  guest?.dispose();
  host = null;
  guest = null;
  changed();
}
