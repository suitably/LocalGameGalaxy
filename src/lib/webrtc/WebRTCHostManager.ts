import { RtcPeer } from './rtcPeer';
import { attachTrackerChannel } from './hostTrackerChannel';
import { forwardTrackerPeer } from './hostForwarding';
import { startHostTracker } from './hostTracker';
import { createLogger } from '../logger';
import { awaitTurnRelay, getIceServers } from './iceServers';
import {
  decodeNdjsonChunk,
  generatePeerId as createPeerId,
  stringToInfoHash as partyIdToInfoHash,
  type WireMessage,
} from './trackerProtocol';
import { certificateIn, keepsCertificate } from './logic/connectionCertificate';
import { applyPeerIdentity } from './logic/peerIdentity';
import { findByConnection } from './peerRegistry';
import { HostHeartbeat } from './logic/hostHeartbeat';
import { runMessageHandler } from './logic/messageHandlers';
import {
  classifyHostDataMessage,
  isForwardableSignal,
  startsNewConnection,
} from './logic/messageRouting';
import { encodeLine, wrapSignal, type WrappedSignal } from './logic/wireMessages';
import type { TrackerPeer } from './trackerTypes';
import { serveLinkedPhones, type HostLineLink } from './logic/lineLink';
import type {
  DataPeer,
  HostMessageListener,
  RemotePeerBase,
  WebRTCHostManagerCallbacks,
} from './hostManagerTypes';

const NAME = 'WebRTCHostManager';
const log = createLogger(NAME);

export type {
  HostMessageListener,
  RemotePeerBase,
  WebRTCHostManagerCallbacks,
} from './hostManagerTypes';

/**
 * `WebRTCHostManager` — BitTorrent Tracker-Based WebRTC Connection Manager
 *
 * Manages the full lifecycle of WebRTC peer connections for the Host side of a
 * Melodiq multiplayer session. Uses `bittorrent-tracker` for peer discovery
 * and `RtcPeer` for WebRTC negotiation.
 *
 * ## Two-Channel Signaling Architecture
 *
 * Connection establishment uses **two distinct WebRTC connections**:
 *
 * ### Channel 1: Tracker Peer (Signaling Layer)
 * Created by the BitTorrent tracker protocol. Used exclusively to exchange
 * WebRTC offers/answers (wrapped in `{ connectionId, signal }` JSON envelopes).
 * Not used for application data.
 *
 * ### Channel 2: Data Peer (Application Layer)
 * Created via `initDataPeer()` once a valid offer arrives on Channel 1.
 * This is the actual WebRTC connection carrying:
 * - DataChannel: JSON game messages (`identify`, `pitch`, queue updates, etc.)
 *
 * ## Peer Lifecycle
 * ```
 * Tracker announces Host → Tracker discovers Phone peer
 *       ↓
 * Channel 1 opens (tracker.on('peer'))
 *       ↓
 * Phone sends wrapped offer: { connectionId, signal: { type: 'offer' } }
 *       ↓
 * Host creates the Data Peer (`RtcPeer`) (initiator: false) via initDataPeer()
 *       ↓
 * SDP exchange completes (ICE negotiation via STUN servers)
 *       ↓
 * Data Peer 'connect' fires → onPeerConnected() callback
 *       ↓
 * Phone sends `identify` message → name/hue/deviceId stored on remotePeer
 *       ↓
 * Application messages flow over Data Peer
 *       ↓
 * Data Peer 'close'/'error' → removePeer() → onPeerDisconnected() callback
 * ```
 *
 * ## Reconnection
 * If a Phone reconnects with the same `deviceId` and proves it (`logic/deviceSecrets.ts`), the `onPeerUpdated` callback
 * fires instead of `onPeerConnected` so the UI can restore the existing player slot.
 *
 * ## Extension Points (for subclasses)
 * - `handleCustomTrackerMessage()`: Override to process tracker-channel messages before default handling.
 * - `handleCustomWebRTCMessage()`: Override to process DataChannel messages before generic dispatch.
 * - `createRemotePeer` callback: Override to inject subclass-specific peer state.
 *
 * ## Without a tracker
 * `serveLink()` adds phones that reach this device over the party room's star (ADR-0014).
 *
 * @see {@link WebRTCMicManager} for the Melodiq audio-streaming specialization.
 */
export class WebRTCHostManager<T extends RemotePeerBase = RemotePeerBase> {
  protected peers: Map<string, T> = new Map();
  /** Pings, last-seen times and round trips of the phones (see `HostHeartbeat`). */
  private heartbeat = new HostHeartbeat({
    peerIds: () => [...this.peers.keys()],
    dropPeer: (peerId) => this.removePeer(peerId),
    broadcastPing: (ping) => this.broadcast(ping),
  });

  // Dynamic callback for session
  public onMessage?: HostMessageListener;

  /** One per code: the party's own, then the former ones that are only forwarded. */
  private stopTrackers: (() => void)[] = [];
  private stopped = false;
  protected partyId: string;
  protected trackerUrls: string[];

  // Callbacks
  protected callbacks?: WebRTCHostManagerCallbacks<T>;
  protected messageListeners: Set<HostMessageListener> = new Set();

  constructor(partyId: string, trackerUrls: string[], callbacks?: WebRTCHostManagerCallbacks<T>) {
    this.partyId = partyId;
    this.trackerUrls = trackerUrls;
    this.callbacks = callbacks;
  }

  on(event: 'message', listener: HostMessageListener): () => void {
    if (event === 'message') this.messageListeners.add(listener);
    return () => this.off(event, listener);
  }

  off(event: 'message', listener: HostMessageListener): void {
    if (event === 'message') {
      this.messageListeners.delete(listener);
    }
  }

  removeAllListeners(): void {
    this.messageListeners.clear();
    this.onMessage = undefined;
  }

  /** `formerPartyIds`: codes this host used before; phones that come there are sent to `partyId`. */
  async start(formerPartyIds: string[] = []): Promise<void> {
    // Without trackers phones can still come in over a link (`serveLink`)
    if (this.trackerUrls.length === 0) return;
    await awaitTurnRelay();
    if (this.stopped) return;
    this.announce(this.partyId, (peer) => this.handleTrackerPeer(peer));
    for (const former of formerPartyIds) {
      this.announce(former, (peer) => forwardTrackerPeer(peer, former, this.partyId));
    }
  }

  private announce(partyId: string, onPeer: (peer: TrackerPeer) => void): void {
    this.stopTrackers.push(
      startHostTracker({
        infoHash: this.stringToInfoHash(partyId),
        peerId: this.generatePeerId(),
        trackerUrls: this.trackerUrls,
        onPeer,
        onAnnounced: () => this.callbacks?.onAnnounced?.(),
      }),
    );
  }

  private handleTrackerPeer(trackerPeer: TrackerPeer): void {
    attachTrackerChannel(trackerPeer, {
      partyId: this.partyId,
      handleCustomMessage: (message, peer) => this.handleCustomTrackerMessage(message, peer),
      onIdentify: (peer, message) => this.applyTrackerIdentity(peer, message),
      onSignal: (peer, wrapped) => this.handleWrappedSignal(peer, wrapped),
    });
  }

  /** Applies a tracker-channel `identify` to the data peer negotiated over that channel. */
  private applyTrackerIdentity(trackerPeer: TrackerPeer, message: WireMessage): void {
    const remotePeer = findByConnection(this.peers.values(), trackerPeer._audioPeerInstance);
    if (remotePeer && trackerPeer._currentConnectionId === message.connectionId) {
      this.applyIdentity(remotePeer, message, 'tracker');
    } else {
      console.warn(
        '[WebRTCHostManager] Received identity for unknown or mismatched peer:',
        message.connectionId,
      );
    }
  }

  // Override to handle custom messages from tracker before they drop
  protected handleCustomTrackerMessage(_message: WireMessage, _trackerPeer: TrackerPeer): boolean {
    return false;
  }

  private handleWrappedSignal(trackerPeer: TrackerPeer, { connectionId, signal }: WrappedSignal) {
    if (startsNewConnection(signal, connectionId, trackerPeer._currentConnectionId)) {
      log.debug('New connection attempt detected:', connectionId);

      trackerPeer._audioPeerInstance?.destroy();
      delete trackerPeer._audioPeerInstance;

      trackerPeer._currentConnectionId = connectionId;
      this.initDataPeer(trackerPeer, connectionId, certificateIn(signal.sdp));
    }

    const dataPeer = trackerPeer._audioPeerInstance;
    if (dataPeer && !dataPeer.destroyed && trackerPeer._currentConnectionId === connectionId) {
      const phone = findByConnection(this.peers.values(), dataPeer);
      if (!isForwardableSignal(signal) || !keepsCertificate(signal, phone?.certificate)) return;

      try {
        dataPeer.signal(signal);
      } catch (e) {
        console.error('[WebRTCHostManager] Signal error:', e);
      }
    }
  }

  private initDataPeer(trackerPeer: TrackerPeer, connectionId: string, certificate?: string) {
    log.debug('Initializing Data Peer for:', connectionId);
    const peerId = this.generatePeerId();

    const dataPeer = new RtcPeer({
      initiator: false,
      trickle: true,
      config: {
        iceServers: getIceServers(),
      },
    });

    trackerPeer._audioPeerInstance = dataPeer;

    const remotePeer = this.addPeer(peerId, connectionId, dataPeer);
    remotePeer.certificate = certificate;

    dataPeer.on('signal', (data) => {
      if (trackerPeer.connected) {
        try {
          trackerPeer.send(encodeLine(wrapSignal(connectionId, data)));
        } catch {
          // Tracker channel closed between the connected check and send; signal is dropped
        }
      }
    });

    dataPeer.on('connect', () => {
      log.debug('Data Peer connected:', peerId);
      this.announceConnected(remotePeer);
    });

    dataPeer.on('data', (data) => this.receive(peerId, data));

    const forgetDataPeer = () => {
      this.removePeer(peerId);
      if (trackerPeer._currentConnectionId === connectionId) {
        delete trackerPeer._currentConnectionId;
        delete trackerPeer._audioPeerInstance;
      }
    };

    dataPeer.on('close', () => {
      log.debug('Data Peer closed:', peerId);
      forgetDataPeer();
    });

    dataPeer.on('error', (e) => {
      console.error('[WebRTCHostManager] Data Peer error:', peerId, e);
      forgetDataPeer();
    });
  }

  /** Registers a phone; its connection may still be opening. */
  private addPeer(peerId: string, connectionId: string, peer: DataPeer): T {
    const name = `Phone ${this.peers.size + 1}`;
    const remotePeer =
      this.callbacks?.createRemotePeer?.(peerId, connectionId, name, peer) ??
      ({ peer, peerId, connectionId, name } as T);
    this.peers.set(peerId, remotePeer);
    this.heartbeat.track(peerId);
    this.callbacks?.onPeerCreated?.(peerId, remotePeer);
    return remotePeer;
  }

  private announceConnected({ peerId, name, hue, connectionId, deviceId }: T): void {
    this.callbacks?.onPeerConnected?.(peerId, name, hue, connectionId, deviceId);
  }

  /** Everything a phone sends, over whichever connection. */
  private receive(peerId: string, data: Uint8Array | string): void {
    const remotePeer = this.peers.get(peerId);
    if (!remotePeer) return;
    for (const message of decodeNdjsonChunk(data)) {
      this.heartbeat.heardFrom(peerId);
      runMessageHandler(NAME, message.type, () => this.handleMessage(remotePeer, message));
    }
  }

  private handleMessage(remotePeer: T, message: WireMessage): void {
    const { peerId } = remotePeer;
    const routed = classifyHostDataMessage(message);
    switch (routed.kind) {
      case 'pong':
        this.heartbeat.recordPong(peerId, routed.t);
        break; // games never see ping/pong
      case 'heartbeat':
        break;
      case 'identify':
        this.applyIdentity(remotePeer, routed.msg, 'WebRTC');
        break;
      case 'app':
        // Pass to subclass handles or generic listeners
        if (!this.handleCustomWebRTCMessage(routed.msg, remotePeer)) {
          this.notifyMessage(peerId, routed.msg);
        }
        break;
    }
  }

  /** Each handler on its own: one that throws does not keep the message from the next. */
  private notifyMessage(peerId: string, message: WireMessage): void {
    const run = (handler: () => void) => runMessageHandler(NAME, message.type, handler);
    run(() => this.callbacks?.onMessage?.(peerId, message));
    this.messageListeners.forEach((listener) => run(() => listener(peerId, message)));
    run(() => this.onMessage?.(peerId, message)); // New dynamic callback
  }

  /**
   * Also serves the phones on `link`, a connection that already exists (the party room's star);
   * they need no tracker and are peers like any other. The returned function lets go of them.
   */
  serveLink(link: HostLineLink): () => void {
    return serveLinkedPhones(link, {
      partyId: this.partyId,
      addPeer: (peer) => {
        const remotePeer = this.addPeer(this.generatePeerId(), 'link', peer);
        this.announceConnected(remotePeer);
        return remotePeer.peerId;
      },
      receive: (peerId, line) => this.receive(peerId, line),
      removePeer: (peerId) => this.removePeer(peerId),
    });
  }

  // Override to handle custom messages via WebRTC
  protected handleCustomWebRTCMessage(_message: WireMessage, _remotePeer: T): boolean {
    return false;
  }

  protected removePeer(peerId: string): void {
    const remotePeer = this.peers.get(peerId);
    if (!remotePeer) return;

    remotePeer.peer.destroy();
    this.callbacks?.onPeerRemoved?.(peerId, remotePeer);
    this.peers.delete(peerId);
    this.heartbeat.forget(peerId);
    this.callbacks?.onPeerDisconnected?.(peerId);
  }

  stop(): void {
    this.heartbeat.stop();
    this.removeAllListeners();
    this.stopped = true;
    this.stopTrackers.forEach((stopTracker) => stopTracker());
    this.stopTrackers = [];
    this.peers.forEach((p) => {
      p.peer.destroy();
      this.callbacks?.onPeerRemoved?.(p.peerId, p);
    });
    this.peers.clear();
  }

  /** Smoothed round trip to a peer in ms, or null before its first pong. */
  getRttMs(peerId: string): number | null {
    return this.heartbeat.getRttMs(peerId);
  }

  /** Bytes still waiting to be sent to a peer (`DataPeer.bufferSize`); null if not connected. */
  bufferedAmount(peerId: string): number | null {
    const peer = this.peers.get(peerId)?.peer;
    return peer?.connected ? peer.bufferSize : null;
  }

  /** False if the message was not sent: the peer is not connected or its connection refused it. */
  sendToPeer(peerId: string, data: unknown): boolean {
    const peer = this.peers.get(peerId)?.peer;
    if (peer?.connected) return this.trySend(peerId, peer, JSON.stringify(data));
    console.warn(`[WebRTCHostManager] Cannot send to ${peerId} - not connected`);
    return false;
  }

  /** Sends `data` to every connected peer, or only to those `include` accepts. */
  broadcast(data: unknown, include?: (peer: T) => boolean): void {
    // Serialized once, not per peer: with many phones this runs 20 times a second
    let json: string | null = null;
    this.peers.forEach((p) => {
      if (p.peer?.connected && (!include || include(p))) {
        json ??= JSON.stringify(data);
        this.trySend(p.peerId, p.peer, json);
      }
    });
  }

  private trySend(peerId: string, peer: DataPeer, json: string): boolean {
    try {
      peer.send(json);
      return true;
    } catch (e) {
      console.error(`[WebRTCHostManager] Failed to send data to ${peerId}:`, e);
      return false;
    }
  }

  private applyIdentity(remotePeer: T, message: WireMessage, source: 'tracker' | 'WebRTC'): void {
    const host = { peers: this.peers, partyId: this.partyId, callbacks: this.callbacks };
    const replaced = applyPeerIdentity(host, remotePeer, message, source);
    // Their later 'close' finds them gone from `peers`, so `removePeer` would not forget them
    for (const peerId of replaced) this.heartbeat.forget(peerId);
  }

  /** Kept as protected hooks so subclasses can override; defaults live in `trackerProtocol.ts`. */
  protected stringToInfoHash(str: string): Uint8Array {
    return partyIdToInfoHash(str);
  }

  protected generatePeerId(): string {
    return createPeerId();
  }
}
