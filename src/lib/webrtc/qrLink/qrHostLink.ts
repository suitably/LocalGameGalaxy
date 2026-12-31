/**
 * Host side of the QR-signaled WebRTC star [ID: LIB-WEBRTC-QR-HOST-LINK] (ADR-0014 path B)
 *
 * No tracker, no broker: `createOffer()` returns a packed offer for a QR code, the guest's packed
 * answer comes back by camera scan (or relayed by a connected participant) into `acceptAnswer()`.
 * Every offer is its own peer connection and can be answered once.
 *
 * The object has the shape `createHostPeerTransport` needs (`PeerHostLike` in
 * `src/modules/room-game/peerTransport.ts`).
 */
import { buildSdp, packHandshake, unpackHandshake } from '../logic/compactSdp';
import { createLogger } from '../../logger';
import { localId } from '../../secureRandom';
import {
  DEFAULT_GATHER_TIMING,
  createLanPeerConnection,
  describeLocal,
  isQrIdentify,
  createMessageReader,
  sendJson,
  watchConnectionLost,
  type DataChannelLike,
  type GatherTiming,
  type PeerConnectionFactory,
  type PeerConnectionLike,
} from './peerConnectionLike';

const log = createLogger('QrHostLink');

export interface QrOffer {
  /** Names this offer in `acceptAnswer` / `cancelOffer`; the peer id once the guest is connected. */
  offerId: string;
  /** Base64url text for the QR code or link fragment. */
  packed: string;
}

export interface QrHostLinkOptions {
  createPeer?: PeerConnectionFactory;
  gatherTiming?: GatherTiming;
}

interface HostPeer {
  pc: PeerConnectionLike;
  channel: DataChannelLike;
  state: 'offered' | 'answered' | 'open';
  deviceId?: string;
}

type MessageListener = (peerId: string, data: unknown) => void;
/** `connected` false: the guest is gone (channel closed). */
type PeerListener = (peerId: string, connected: boolean) => void;

export class QrHostLink {
  private readonly peers = new Map<string, HostPeer>();
  private readonly messageListeners = new Set<MessageListener>();
  private readonly peerListeners = new Set<PeerListener>();
  private readonly createPeer: PeerConnectionFactory;
  private readonly gatherTiming: GatherTiming;

  constructor(options: QrHostLinkOptions = {}) {
    this.createPeer = options.createPeer ?? createLanPeerConnection;
    this.gatherTiming = options.gatherTiming ?? DEFAULT_GATHER_TIMING;
  }

  /** A fresh offer for one guest, or null if this device cannot create one. */
  async createOffer(): Promise<QrOffer | null> {
    const offerId = localId('qr');
    const pc = this.createPeer();
    const channel = pc.createDataChannel('room');
    const peer: HostPeer = { pc, channel, state: 'offered' };
    this.peers.set(offerId, peer);

    channel.addEventListener('open', () => {
      peer.state = 'open';
      this.notifyPeer(offerId, true);
    });
    channel.addEventListener('close', () => this.drop(offerId));
    watchConnectionLost(pc, () => this.drop(offerId));
    const read = createMessageReader();
    channel.addEventListener('message', (event) => this.onMessage(offerId, peer, read(event)));

    try {
      const description = await describeLocal(pc, this.gatherTiming);
      const packed = description && packHandshake(description);
      if (packed && this.peers.has(offerId)) return { offerId, packed };
    } catch (err) {
      log.warn('Could not create an offer:', err);
    }
    this.drop(offerId);
    return null;
  }

  /**
   * Applies a guest's packed answer to its offer. False if the offer is unknown or already
   * answered, or the answer is malformed; true means the connection attempt started, the guest
   * shows up in `on('peer')` once the channel is open.
   */
  async acceptAnswer(offerId: string, packedAnswer: string): Promise<boolean> {
    const peer = this.peers.get(offerId);
    const answer = unpackHandshake(packedAnswer);
    if (!peer || peer.state !== 'offered' || !answer) return false;
    peer.state = 'answered';
    try {
      await peer.pc.setRemoteDescription({ type: 'answer', sdp: buildSdp(answer, 'answer') });
      return true;
    } catch (err) {
      log.warn('Answer rejected:', err);
      this.drop(offerId);
      return false;
    }
  }

  /** Throws an unused offer away (the QR code is no longer shown). */
  cancelOffer(offerId: string): void {
    if (this.peers.get(offerId)?.state === 'offered') this.drop(offerId);
  }

  on(event: 'message', listener: MessageListener): () => void;
  on(event: 'peer', listener: PeerListener): () => void;
  on(event: 'message' | 'peer', listener: MessageListener | PeerListener): () => void {
    const set: Set<MessageListener | PeerListener> =
      event === 'message' ? this.messageListeners : this.peerListeners;
    set.add(listener);
    return () => {
      set.delete(listener);
    };
  }

  /** Called when a guest's channel opens (`PeerHostLike.onPeerConnected`). */
  onPeerConnected(listener: (peerId: string) => void): () => void {
    return this.on('peer', (peerId, connected) => {
      if (connected) listener(peerId);
    });
  }

  /** Called when a guest is gone (`PeerHostLike.onPeerDisconnected`). */
  onPeerDisconnected(listener: (peerId: string) => void): () => void {
    return this.on('peer', (peerId, connected) => {
      if (!connected) listener(peerId);
    });
  }

  /** False if the message was refused (see `sendJson`). */
  sendToPeer(peerId: string, data: unknown): boolean {
    const peer = this.peers.get(peerId);
    if (peer?.state !== 'open') return true;
    const result = sendJson(peer.channel, data);
    if (result !== 'sent') log.warn(`Message not sent (${result}) to`, peerId);
    return result !== 'refused';
  }

  /** Bytes still waiting on the guest's channel (`PeerHostLike.bufferedAmount`). */
  bufferedAmount(peerId: string): number | null {
    const peer = this.peers.get(peerId);
    return peer?.state === 'open' ? (peer.channel.bufferedAmount ?? 0) : null;
  }

  broadcast(data: unknown): boolean {
    const sent = this.getConnectedPeers().map(({ peerId }) => this.sendToPeer(peerId, data));
    return !sent.includes(false);
  }

  getConnectedPeers(): { peerId: string; deviceId?: string }[] {
    return [...this.peers]
      .filter(([, peer]) => peer.state === 'open')
      .map(([peerId, peer]) => ({ peerId, deviceId: peer.deviceId }));
  }

  dispose(): void {
    for (const offerId of [...this.peers.keys()]) this.drop(offerId);
    this.messageListeners.clear();
    this.peerListeners.clear();
  }

  private onMessage(peerId: string, peer: HostPeer, data: unknown): void {
    if (data === undefined) return;
    if (isQrIdentify(data)) {
      this.replaceEarlierConnection(peerId, data.deviceId);
      peer.deviceId = data.deviceId;
      return;
    }
    for (const listener of [...this.messageListeners]) listener(peerId, data);
  }

  /** A guest that reconnects (reload, new scan) replaces its old, possibly dead connection. */
  private replaceEarlierConnection(peerId: string, deviceId: string): void {
    for (const [otherId, other] of [...this.peers]) {
      if (otherId !== peerId && other.deviceId === deviceId) this.drop(otherId);
    }
  }

  private drop(peerId: string): void {
    const peer = this.peers.get(peerId);
    if (!peer) return;
    this.peers.delete(peerId);
    const wasOpen = peer.state === 'open';
    try {
      peer.channel.close();
      peer.pc.close();
    } catch (err) {
      log.warn('Closing a peer failed:', err);
    }
    if (wasOpen) this.notifyPeer(peerId, false);
  }

  private notifyPeer(peerId: string, connected: boolean): void {
    for (const listener of [...this.peerListeners]) listener(peerId, connected);
  }
}
