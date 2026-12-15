import SimplePeer from 'simple-peer';
import Client from 'bittorrent-tracker';
import { attachTrackerChannel } from './hostTrackerChannel';
import { createLogger } from '../logger';
import { getIceServers } from './iceServers';
import {
  decodeNdjsonChunk,
  filterTrackerUrlsForPage,
  generatePeerId as createPeerId,
  stringToInfoHash as partyIdToInfoHash,
  type WireMessage,
} from './trackerProtocol';
import type { PeerIdentity } from './peerRegistry';
import { applyPeerIdentity } from './logic/peerIdentity';
import { HostHeartbeat } from './logic/hostHeartbeat';
import {
  classifyHostDataMessage,
  isForwardableSignal,
  startsNewConnection,
} from './logic/messageRouting';
import { encodeLine, wrapSignal, type WrappedSignal } from './logic/wireMessages';
import type { TrackerPeer } from './trackerTypes';
import type {
  HostMessageListener,
  RemotePeerBase,
  WebRTCHostManagerCallbacks,
} from './hostManagerTypes';

const log = createLogger('WebRTCHostManager');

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
 * and `simple-peer` for WebRTC negotiation.
 *
 * ## Two-Channel Signaling Architecture
 *
 * Connection establishment uses **two distinct SimplePeer connections**:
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
 * - MediaStream track: Phone microphone audio for pitch detection.
 *
 * ## Peer Lifecycle
 * ```
 * Tracker announces Host → Tracker discovers Phone peer
 *       ↓
 * Channel 1 opens (tracker.on('peer'))
 *       ↓
 * Phone sends wrapped offer: { connectionId, signal: { type: 'offer' } }
 *       ↓
 * Host creates SimplePeer Data Peer (initiator: false) via initDataPeer()
 *       ↓
 * SDP exchange completes (ICE negotiation via STUN servers)
 *       ↓
 * Data Peer 'connect' fires → onPeerConnected() callback
 *       ↓
 * Phone sends `identify` message → name/hue/deviceId stored on remotePeer
 *       ↓
 * Application messages and audio stream flow over Data Peer
 *       ↓
 * Data Peer 'close'/'error' → removePeer() → onPeerDisconnected() callback
 * ```
 *
 * ## Reconnection
 * If a Phone reconnects with the same `deviceId`, the `onPeerUpdated` callback
 * fires instead of `onPeerConnected` so the UI can restore the existing player slot.
 *
 * ## Extension Points (for subclasses)
 * - `handleCustomTrackerMessage()`: Override to process tracker-channel messages before default handling.
 * - `handleCustomWebRTCMessage()`: Override to process DataChannel messages before generic dispatch.
 * - `createRemotePeer` callback: Override to inject subclass-specific peer state.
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

  private trackerClient: Client | null = null;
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
    if (event === 'message') {
      this.messageListeners.add(listener);
    }
    return () => {
      this.off(event, listener);
    };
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

  async start(): Promise<void> {
    const infoHash = this.stringToInfoHash(this.partyId);
    const peerId = this.generatePeerId();

    const finalTrackers = filterTrackerUrlsForPage(this.trackerUrls);
    log.debug('Using trackers:', finalTrackers);

    if (finalTrackers.length === 0) {
      console.warn('[WebRTCHostManager] No trackers provided. Connection will not be possible.');
    }

    this.trackerClient = new Client({
      infoHash,
      peerId,
      announce: finalTrackers,
      port: 0,
      rtcConfig: {
        iceServers: getIceServers(),
      },
    });

    this.trackerClient.on('peer', (peer) => {
      this.handleTrackerPeer(peer);
    });

    this.trackerClient.on('warning', (err) => {
      log.debug('Tracker warning:', err);
    });

    this.trackerClient.on('error', (err) => {
      console.error('[WebRTCHostManager] Tracker error:', err);
    });

    this.trackerClient.start();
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
    const remotePeer = Array.from(this.peers.values()).find(
      (p) =>
        trackerPeer._audioPeerInstance === p.peer &&
        trackerPeer._currentConnectionId === message.connectionId,
    );
    if (remotePeer) {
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
      this.initDataPeer(trackerPeer, connectionId);
    }

    const dataPeer = trackerPeer._audioPeerInstance;
    if (dataPeer && !dataPeer.destroyed && trackerPeer._currentConnectionId === connectionId) {
      if (!isForwardableSignal(signal)) {
        return;
      }

      try {
        dataPeer.signal(signal);
      } catch (e) {
        console.error('[WebRTCHostManager] Signal error:', e);
      }
    }
  }

  private initDataPeer(trackerPeer: TrackerPeer, connectionId: string) {
    log.debug('Initializing Data Peer for:', connectionId);
    const peerId = this.generatePeerId();

    const dataPeer = new SimplePeer({
      initiator: false,
      trickle: true,
      config: {
        iceServers: getIceServers(),
      },
    });

    trackerPeer._audioPeerInstance = dataPeer;

    const name = `Phone ${this.peers.size + 1}`;
    let remotePeer: T;
    if (this.callbacks?.createRemotePeer) {
      remotePeer = this.callbacks.createRemotePeer(peerId, connectionId, name, dataPeer);
    } else {
      remotePeer = {
        peer: dataPeer,
        peerId,
        connectionId,
        name,
      } as T;
    }

    this.peers.set(peerId, remotePeer);
    this.heartbeat.track(peerId);
    this.callbacks?.onPeerCreated?.(peerId, remotePeer);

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
      // Some peers might just be data
      this.callbacks?.onPeerConnected?.(
        peerId,
        remotePeer.name,
        remotePeer.hue,
        remotePeer.connectionId,
        remotePeer.deviceId,
      );
    });

    dataPeer.on('data', (data) => {
      try {
        for (const message of decodeNdjsonChunk(data)) {
          this.heartbeat.heardFrom(peerId);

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
                this.callbacks?.onMessage?.(peerId, routed.msg);
                this.messageListeners.forEach((listener) => listener(peerId, routed.msg));
                this.onMessage?.(peerId, routed.msg); // New dynamic callback
              }
              break;
          }
        }
      } catch {
        // console.error('[WebRTCHostManager] Error parsing WebRTC data:', e);
      }
    });

    dataPeer.on('track', (track, stream) => {
      log.debug('Received track from phone:', track.kind, stream.id, peerId);
    });

    dataPeer.on('stream', (stream) => {
      log.debug('Received stream from phone:', peerId);
      this.callbacks?.onStream?.(peerId, stream);
    });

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
    if (this.trackerClient) {
      this.trackerClient.stop();
      this.trackerClient.destroy();
      this.trackerClient = null;
    }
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

  sendToPeer(peerId: string, data: unknown): void {
    const remotePeer = this.peers.get(peerId);
    if (remotePeer && remotePeer.peer && remotePeer.peer.connected) {
      try {
        remotePeer.peer.send(JSON.stringify(data));
      } catch (e) {
        console.error(`[WebRTCHostManager] Failed to send data to ${peerId}:`, e);
      }
    } else {
      console.warn(`[WebRTCHostManager] Cannot send to ${peerId} - not connected`);
    }
  }

  /** Sends `data` to every connected peer, or only to those `include` accepts. */
  broadcast(data: unknown, include?: (peer: T) => boolean): void {
    // Serialized once, not per peer: with many phones this runs 20 times a second
    let json: string | null = null;
    this.peers.forEach((p) => {
      if (p.peer && p.peer.connected && (!include || include(p))) {
        try {
          json ??= JSON.stringify(data);
          p.peer.send(json);
        } catch (e) {
          console.error(`[WebRTCHostManager] Failed to broadcast to ${p.peerId}:`, e);
        }
      }
    });
  }

  private applyIdentity(remotePeer: T, identity: PeerIdentity, source: 'tracker' | 'WebRTC'): void {
    const replaced = applyPeerIdentity(this.peers, remotePeer, identity, source, this.callbacks);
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
