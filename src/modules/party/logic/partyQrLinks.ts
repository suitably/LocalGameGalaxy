/**
 * The direct (QR-signaled) connections of a party room [ID: LOGIC-PARTY-QR-LINKS] (ADR-0014)
 *
 * One per device and room, kept outside React so they survive the way from the lobby into a
 * game: `PartyQrHost` on the host (shows offers, takes scanned answers), `PartyQrGuest` on a
 * guest (answers the offer from the invite QR). Each names itself as the room's star
 * (`setRoomStar`), so lobby and games use it as soon as it is open and the brokers otherwise.
 */
import { QrClientLink, type QrClientState } from '../../../lib/webrtc/qrLink/qrClientLink';
import { QrHostLink } from '../../../lib/webrtc/qrLink/qrHostLink';
import type { PeerConnectionFactory } from '../../../lib/webrtc/qrLink/peerConnectionLike';
import {
  addRoomStarHost,
  getRoomTransport,
  setRoomStar,
  type RoomTransport,
} from '../../room-game';
import { localId } from '../../../lib/secureRandom';
import {
  createPartyQrRelayClient,
  servePartyQrRelay,
  type RelayClient,
  type ScanResult,
} from './partyQrRelay';
import { formatAnswer, parseAnswer, type QrHandshake } from './qrJoin';

type Listener = () => void;

class Store<T> {
  private readonly listeners = new Set<Listener>();
  private value: T;
  constructor(initial: T) {
    this.value = initial;
  }
  getSnapshot = (): T => this.value;
  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  protected set(next: T): void {
    this.value = next;
    for (const listener of [...this.listeners]) listener();
  }
}

export interface PartyQrHostSnapshot {
  /** The offer to put into the invite QR, or null while it is being made (or WebRTC is missing). */
  offer: QrHandshake | null;
  /** Guests connected directly right now. */
  guests: number;
}

export type { ScanResult };

/** An offer made for a relaying participant is dropped when nobody answers it in this time. */
const RELAY_OFFER_TTL_MS = 3 * 60 * 1000;

export class PartyQrHost extends Store<PartyQrHostSnapshot> {
  readonly roomId: string;
  private readonly link: QrHostLink;
  private disposed = false;
  private warning = false;
  private readonly stopRelay: () => void;
  private readonly leaveStar: () => void;

  constructor(
    roomId: string,
    selfId: string,
    createPeer?: PeerConnectionFactory,
    transport: RoomTransport = getRoomTransport(roomId),
  ) {
    super({ offer: null, guests: 0 });
    this.roomId = roomId;
    this.link = new QrHostLink({ createPeer });
    this.link.on('peer', () => this.update(this.getSnapshot().offer));
    this.leaveStar = addRoomStarHost(roomId, selfId, this.link);
    this.stopRelay = servePartyQrRelay(roomId, selfId, this, transport);
    void this.renewOffer();
  }

  /** A fresh offer for a participant who adds a player (`partyQrRelay.ts`). */
  async createRelayOffer(): Promise<QrHandshake | null> {
    const offer = await this.link.createOffer();
    if (offer) setTimeout(() => this.link.cancelOffer(offer.offerId), RELAY_OFFER_TTL_MS);
    return offer;
  }

  /** Takes the text of a scanned QR code (or one relayed by a participant). */
  async acceptScan(text: string): Promise<ScanResult> {
    const answer = parseAnswer(text);
    if (!answer) return 'not-an-answer';
    const accepted = await this.link.acceptAnswer(answer.offerId, answer.packed);
    // The shown offer is used up: the next guest needs a fresh one.
    if (answer.offerId === this.getSnapshot().offer?.offerId) void this.renewOffer();
    return accepted ? 'accepted' : 'refused';
  }

  dispose(): void {
    this.disposed = true;
    this.stopRelay();
    this.warnBeforeLeaving(false);
    this.link.dispose();
    this.leaveStar();
  }

  private async renewOffer(): Promise<void> {
    const previous = this.getSnapshot().offer;
    if (previous) this.link.cancelOffer(previous.offerId);
    this.update(null);
    const offer = await this.link.createOffer();
    if (!this.disposed) this.update(offer);
  }

  private update(offer: QrHandshake | null): void {
    const guests = this.link.getConnectedPeers().length;
    this.set({ offer, guests });
    this.warnBeforeLeaving(guests > 0);
  }

  /**
   * A reload or closed tab on the host drops every direct guest, and each has to be scanned
   * again: while guests are connected the browser asks before leaving the page.
   */
  private warnBeforeLeaving(on: boolean): void {
    if (typeof window === 'undefined' || on === this.warning) return;
    this.warning = on;
    if (on) window.addEventListener('beforeunload', askBeforeUnload);
    else window.removeEventListener('beforeunload', askBeforeUnload);
  }
}

const askBeforeUnload = (event: BeforeUnloadEvent): void => {
  event.preventDefault();
};

export interface PartyQrGuestSnapshot {
  /** `failed`: the offer could not be answered (used up, malformed, no WebRTC). */
  state: QrClientState | 'failed';
  /** Text of the QR code to show to the host, once the answer exists. */
  answerText: string | null;
}

export class PartyQrGuest extends Store<PartyQrGuestSnapshot> {
  readonly roomId: string;
  private readonly selfId: string;
  private readonly link: QrClientLink;
  private relayClient: RelayClient | null = null;

  constructor(
    roomId: string,
    selfId: string,
    offer: QrHandshake,
    createPeer?: PeerConnectionFactory,
  ) {
    super({ state: 'idle', answerText: null });
    this.roomId = roomId;
    this.selfId = selfId;
    const link = new QrClientLink({ deviceId: selfId, createPeer });
    this.link = link;
    link.onState((state) => this.set({ ...this.getSnapshot(), state }));
    // Named before the link opens, so the state the host sends on open is heard.
    setRoomStar(roomId, { role: 'guest', link, selfId, isOpen: () => link.state === 'open' });
    void link.answer(offer.packed).then((packed) => {
      if (packed) {
        const answerText = formatAnswer({ offerId: offer.offerId, packed });
        this.set({ ...this.getSnapshot(), answerText });
      } else this.set({ state: 'failed', answerText: null });
    });
  }

  /** For adding a player on the host's behalf; `hostId` gives the room's current host. */
  relay(
    hostId: () => string | null,
    transport: RoomTransport = getRoomTransport(this.roomId),
  ): RelayClient {
    this.relayClient ??= createPartyQrRelayClient(this.roomId, this.selfId, hostId, transport, () =>
      localId('rq'),
    );
    return this.relayClient;
  }

  dispose(): void {
    this.relayClient?.stop();
    this.link.close();
    setRoomStar(this.roomId, null);
  }
}

let host: PartyQrHost | null = null;
let guest: PartyQrGuest | null = null;
const changeListeners = new Set<Listener>();
const changed = () => [...changeListeners].forEach((listener) => listener());

/** Tells when this device's host or guest link object is created or dropped. */
export function subscribePartyQrLinks(listener: Listener): () => void {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

/** The host side for `roomId`; created on first use, replaces the one of another room. */
export function openPartyQrHost(
  roomId: string,
  selfId: string,
  createPeer?: PeerConnectionFactory,
): PartyQrHost {
  if (host?.roomId !== roomId) {
    host?.dispose();
    host = new PartyQrHost(roomId, selfId, createPeer);
    changed();
  }
  return host;
}

/** Answers `offer` for `roomId`; an earlier attempt of this device is dropped. */
export function startPartyQrGuest(
  roomId: string,
  selfId: string,
  offer: QrHandshake,
  createPeer?: PeerConnectionFactory,
): PartyQrGuest {
  guest?.dispose();
  guest = new PartyQrGuest(roomId, selfId, offer, createPeer);
  changed();
  return guest;
}

export const currentPartyQrHost = (roomId: string): PartyQrHost | null =>
  host?.roomId === roomId ? host : null;

export const currentPartyQrGuest = (roomId: string): PartyQrGuest | null =>
  guest?.roomId === roomId ? guest : null;

/** Ends this device's direct connections (leaving the party). */
export function closePartyQrLinks(): void {
  if (!host && !guest) return;
  host?.dispose();
  guest?.dispose();
  host = null;
  guest = null;
  changed();
}

/** True when this device had a direct connection to the room's host and lost it. */
export const lostPartyQrLink = (roomId: string): boolean =>
  currentPartyQrGuest(roomId)?.getSnapshot().state === 'closed';
