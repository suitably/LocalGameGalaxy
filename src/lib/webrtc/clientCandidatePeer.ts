import { RtcPeer } from './rtcPeer';
import { createLogger } from '../logger';
import { getIceServers } from './iceServers';
import { decodeNdjsonChunk, type WireMessage } from './trackerProtocol';
import { HEARTBEAT_CHECK_MS, isPeerStale, pongFor } from './heartbeat';
import { runMessageHandler } from './logic/messageHandlers';
import { classifyClientMessage } from './logic/messageRouting';
import { encodeLine, identifyMessage, wrapSignal, type ClientIdentity } from './logic/wireMessages';
import type { TrackerPeer } from './trackerTypes';

const log = createLogger('WebRTCClient');

/** Time a candidate gets to connect; ICE over mobile data or a TURN relay takes several seconds. */
const CONNECTION_TIMEOUT_MS = 10000;
/** Delay before a connection that dropped is searched again (`autoConnect`). */
export const RECONNECT_DELAY_MS = 1500;

/** Connection id of each candidate peer this phone started; it names the peer in `identify`. */
export const connectionIds = new WeakMap<RtcPeer, string>();

/**
 * Tells the host who this phone is, over the data channel and (when given) the tracker channel.
 * Does nothing without an identity or for a peer this phone did not start.
 */
export function sendIdentity(
  peer: RtcPeer,
  identity: ClientIdentity | undefined,
  trackerPeer?: TrackerPeer,
): void {
  const connectionId = connectionIds.get(peer);
  if (!identity || !connectionId) return;
  const identityMsg = identifyMessage(identity, connectionId);
  if (peer.connected) peer.send(JSON.stringify(identityMsg));
  if (trackerPeer && trackerPeer.connected) trackerPeer.send(encodeLine(identityMsg));
}

/** Destroys every peer of the set and empties it; a peer that is already gone is skipped. */
export function destroyPeers(peers: Set<RtcPeer>): void {
  peers.forEach((p) => {
    try {
      p.destroy();
    } catch {
      // Candidate already destroyed or failed; nothing left to clean up
    }
  });
  peers.clear();
}

/** What a candidate peer needs from the `useWebRTCClient` that owns it. */
export interface CandidateHost {
  /** True once a candidate won the race. */
  isConnected: () => boolean;
  /** The winning peer, or null. */
  activePeer: () => RtcPeer | null;
  /** The certificate that proves this phone (`partyCertificate.ts`), if it has one. */
  certificate?: RTCCertificate;
  /** Peers still racing; the candidate adds itself and removes itself when it closes. */
  candidates: Set<RtcPeer>;
  /** An application message arrived on the active peer. */
  onAppMessage: (message: WireMessage) => void;
  /** This candidate connected first. */
  onWon: (peer: RtcPeer, trackerPeer: TrackerPeer) => void;
  /** The active peer closed; `error` is the last error it reported. */
  onLost: (error: Error | null) => void;
  /** A candidate ended without winning: try the next tracker peer. */
  onEnded: (trackerPeerId: string) => void;
}

/**
 * Starts one candidate data peer (`initiator: true`) towards the host found over `trackerPeer`
 * and wires its negotiation, heartbeat, timeout and close handling.
 */
export function startCandidatePeer(
  trackerPeer: TrackerPeer,
  trackerPeerId: string,
  host: CandidateHost,
): void {
  log.debug('Host verified on tracker. Initiating WebRTC Data & Audio peer...', trackerPeerId);

  const setupAudioPeer = () => {
    let connectionTimeout: ReturnType<typeof setTimeout> | undefined;

    try {
      const peer = new RtcPeer({
        initiator: true,
        trickle: true,
        config: {
          iceServers: getIceServers(),
          ...(host.certificate && { certificates: [host.certificate] }),
        },
      });

      const connectionId = Math.random().toString(36).substring(2) + Date.now().toString(36);
      connectionIds.set(peer, connectionId);

      host.candidates.add(peer);

      connectionTimeout = setTimeout(() => {
        if (!peer.destroyed && !peer.connected) {
          console.warn('[WebRTCClient] Candidate connection timed out:', connectionId);
          peer.destroy();
        }
      }, CONNECTION_TIMEOUT_MS);

      peer.on('signal', (data) => {
        if (trackerPeer.connected) {
          try {
            trackerPeer.send(encodeLine(wrapSignal(connectionId, data)));
          } catch (e) {
            console.error('[WebRTCClient] Failed to send signal:', e);
          }
        }
      });

      // Heartbeat: no ping from the host for too long means it is gone; closing the peer
      // takes the normal reconnect path below.
      let lastPingAt = Date.now();
      const heartbeat = setInterval(() => {
        if (host.activePeer() === peer && isPeerStale(lastPingAt, Date.now())) {
          console.warn('[WebRTCClient] Host went silent, reconnecting');
          peer.destroy();
        }
      }, HEARTBEAT_CHECK_MS);

      const onData = (data: Uint8Array | string) => {
        for (const message of decodeNdjsonChunk(data)) {
          runMessageHandler('WebRTCClient', message.type, () => {
            const routed = classifyClientMessage(message, connectionId);
            if (routed.kind === 'signal') {
              if (!peer.destroyed) peer.signal(routed.signal);
            } else if (routed.kind === 'ping') {
              lastPingAt = Date.now();
              if (peer.connected) {
                peer.send(JSON.stringify(pongFor({ type: 'ping', t: routed.t })));
              }
            } else if (routed.kind === 'app' && host.activePeer() === peer) {
              // Forward application-level messages directly
              host.onAppMessage(routed.msg);
            }
          });
        }
      };

      trackerPeer.on('data', onData);
      peer.on('data', onData);

      peer.on('connect', () => {
        clearTimeout(connectionTimeout);

        if (host.isConnected()) {
          peer.destroy();
          return;
        }

        log.debug('Connected to host! (We won the race)');
        lastPingAt = Date.now();
        host.onWon(peer, trackerPeer);
      });

      // The signaling channel is gone: a candidate that still connects cannot finish, and its
      // 'close' below goes on with the next tracker peer.
      const onTrackerClose = () => {
        if (!host.isConnected() && host.activePeer() !== peer) peer.destroy();
      };
      trackerPeer.on('close', onTrackerClose);

      // RtcPeer emits 'close' right after 'error'; the close handler resets and reconnects.
      let lastError: Error | null = null;
      peer.on('error', (err) => {
        clearTimeout(connectionTimeout);
        lastError = err;
      });

      peer.on('close', () => {
        clearTimeout(connectionTimeout);
        clearInterval(heartbeat);
        host.candidates.delete(peer);

        if (host.isConnected() && host.activePeer() === peer) host.onLost(lastError);
        trackerPeer.off('data', onData);
        trackerPeer.off('close', onTrackerClose);

        if (!host.isConnected()) {
          host.onEnded(trackerPeerId);
        }
      });
    } catch {
      if (connectionTimeout) clearTimeout(connectionTimeout);
      host.onEnded(trackerPeerId);
    }
  };

  if (trackerPeer.connected) {
    setupAudioPeer();
  } else {
    trackerPeer.on('connect', setupAudioPeer);
  }
}
