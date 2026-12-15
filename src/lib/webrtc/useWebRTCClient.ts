import { useEffect, useRef, useState, useCallback } from 'react';
import SimplePeer from 'simple-peer';
import Client from 'bittorrent-tracker';
import { awaitTurnRelay, getIceServers } from './iceServers';
import { RECONNECT_DELAY_MS, sendIdentity, startCandidatePeer } from './clientCandidatePeer';
import {
  filterTrackerUrlsForPage,
  generatePeerId,
  stringToInfoHash,
  type WireMessage,
} from './trackerProtocol';
import type { TrackerPeer } from './trackerTypes';
import { trackerPeerKey } from './logic/messageRouting';
import { probeTrackerPeer } from './clientDiscovery';
import { useRetryOnResume } from './useRetryOnResume';
import type { ClientIdentity } from './logic/wireMessages';
import { discoveryRetryDelay } from './discoveryRetry';

const MAX_CANDIDATES = 4;

/** Destroys every peer of the set and empties it; a peer that is already gone is skipped. */
function destroyPeers(peers: Set<SimplePeer.Instance>): void {
  peers.forEach((p) => {
    try {
      p.destroy();
    } catch {
      // Candidate already destroyed or failed; nothing left to clean up
    }
  });
  peers.clear();
}

/**
 * Options for configuring the WebRTC Client hook.
 */
export interface WebRTCClientOptions<TMessage extends WireMessage = WireMessage> {
  /** Callback triggered when the connection status changes. */
  onStatusChange?: (message: string, className: string) => void;
  /** Callback triggered when a data channel message is received from the host. */
  onMessage?: (message: TMessage) => void;
  /** Whether to automatically connect to the party on mount or when partyId changes. */
  autoConnect?: boolean;
  /** Async callback to request and return the microphone audio MediaStream. */
  getMediaStream?: () => Promise<MediaStream | null>;
  /** Callback to obtain player identity info (name, color hue, persistent deviceId). */
  getIdentity?: () => ClientIdentity;
}

/**
 * Hook managing the client-side (Phone/Singer) WebRTC connection and signaling lifecycle.
 *
 * It initiates a WebSocket-based BitTorrent tracker client, announces the party room,
 * discovers the host, and establishes a secure peer-to-peer data and audio stream connection.
 *
 * Handles concurrent candidate connection racing, timeout-based retries, and automatic reconnection.
 *
 * @param partyId - The unique session room code.
 * @param trackerUrls - List of tracker WebSockets urls to try.
 * @param options - Event handlers and data getters.
 * @typeParam TMessage - Shape of the application messages the host sends. The wire carries any
 *   JSON object, so this is the caller's contract with its host, not something checked here.
 */
export function useWebRTCClient<TMessage extends WireMessage = WireMessage>(
  partyId: string | null,
  trackerUrls: string[],
  options: WebRTCClientOptions<TMessage> = {},
) {
  const optionsRef = useRef<WebRTCClientOptions<TMessage>>(options);
  // Extra message listeners next to `options.onMessage` (e.g. a room transport).
  const messageListenersRef = useRef(new Set<(message: TMessage) => void>());
  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  const { autoConnect = true } = options;

  const [statusClassName, setStatusClassName] = useState('status-connecting');
  const [statusMessage, setStatusMessage] = useState('Initializing...');
  const [isConnected, setIsConnected] = useState(false);
  const [peer, setPeer] = useState<SimplePeer.Instance | null>(null);

  const peerRef = useRef<SimplePeer.Instance | null>(null);
  const trackerClientRef = useRef<Client | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  const handledTrackerPeersRef = useRef<Set<string>>(new Set());
  const candidatePeersRef = useRef<Set<SimplePeer.Instance>>(new Set());
  const pendingPeerCandidatesRef = useRef<TrackerPeer[]>([]);
  const isWebRTCConnectedRef = useRef<boolean>(false);
  const connectRef = useRef<(() => Promise<void>) | undefined>(undefined);
  const initiateConnectionRef = useRef<
    ((trackerPeer: TrackerPeer, trackerPeerId: string) => void) | undefined
  >(undefined);

  const updateStatus = useCallback((message: string, className: string) => {
    setStatusMessage(message);
    setStatusClassName(className);
    optionsRef.current.onStatusChange?.(message, className);
  }, []);

  const initiatedTrackersRef = useRef<Set<string>>(new Set());
  const discoveryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Counts connect() calls; an attempt that was overtaken while waiting for the microphone stops. */
  const connectAttemptRef = useRef(0);
  const lastConnectAtRef = useRef(0);

  const stopDiscoveryRetry = useCallback(() => {
    if (discoveryTimerRef.current) clearTimeout(discoveryTimerRef.current);
    discoveryTimerRef.current = null;
  }, []);

  /** Leaves the tracker swarm so later phones' offers reach the host, not this phone. */
  const leaveSwarm = useCallback(() => {
    stopDiscoveryRetry();
    const trackerClient = trackerClientRef.current;
    if (!trackerClient) return;
    trackerClientRef.current = null;
    try {
      trackerClient.stop();
      trackerClient.destroy();
    } catch (e) {
      console.warn('[WebRTCClient] Failed to leave tracker swarm:', e);
    }
  }, [stopDiscoveryRetry]);

  const cleanup = useCallback(() => {
    connectAttemptRef.current++;
    stopDiscoveryRetry();
    if (peerRef.current) {
      peerRef.current.destroy();
      peerRef.current = null;
      setPeer(null);
    }
    if (trackerClientRef.current) {
      trackerClientRef.current.stop();
      trackerClientRef.current.destroy();
      trackerClientRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }

    handledTrackerPeersRef.current.clear();
    initiatedTrackersRef.current.clear();
    destroyPeers(candidatePeersRef.current);
    isWebRTCConnectedRef.current = false;
    setIsConnected(false);
    pendingPeerCandidatesRef.current = [];
  }, [stopDiscoveryRetry]);

  const processNextPendingPeer = useCallback((trackerPeerId: string) => {
    handledTrackerPeersRef.current.delete(trackerPeerId); // allow retry just in case it was cleaned up
    initiatedTrackersRef.current.delete(trackerPeerId);
    if (
      candidatePeersRef.current.size < MAX_CANDIDATES &&
      pendingPeerCandidatesRef.current.length > 0
    ) {
      const nextPeer = pendingPeerCandidatesRef.current.shift();
      if (nextPeer) initiateConnectionRef.current?.(nextPeer, trackerPeerKey(nextPeer));
    }
  }, []);

  const initiateConnection = useCallback(
    (trackerPeer: TrackerPeer, trackerPeerId: string) => {
      startCandidatePeer(trackerPeer, trackerPeerId, {
        mediaStream: () => mediaStreamRef.current || undefined,
        isConnected: () => isWebRTCConnectedRef.current,
        activePeer: () => peerRef.current,
        candidates: candidatePeersRef.current,
        onAppMessage: (message) => {
          const appMessage = message as TMessage;
          optionsRef.current.onMessage?.(appMessage);
          for (const listener of [...messageListenersRef.current]) listener(appMessage);
        },
        onWon: (peer, tracker) => {
          isWebRTCConnectedRef.current = true;
          setIsConnected(true);
          peerRef.current = peer;
          setPeer(peer);
          updateStatus('Connected', 'status-connected');

          sendIdentity(peer, optionsRef.current.getIdentity?.(), tracker);

          candidatePeersRef.current.delete(peer);
          destroyPeers(candidatePeersRef.current);
          pendingPeerCandidatesRef.current = [];
          leaveSwarm();
        },
        onLost: (error) => {
          isWebRTCConnectedRef.current = false;
          setIsConnected(false);
          if (error) {
            updateStatus(`Connection lost: ${error.message}`, 'status-error');
          } else {
            updateStatus('Disconnected', 'status-disconnected');
          }

          if (optionsRef.current.autoConnect) {
            setTimeout(() => {
              if (!isWebRTCConnectedRef.current) {
                connectRef.current?.();
              }
            }, RECONNECT_DELAY_MS);
          }
        },
        onEnded: processNextPendingPeer,
      });
    },
    [updateStatus, processNextPendingPeer, leaveSwarm],
  );

  const setupPeerConnection = useCallback(
    (trackerPeer: TrackerPeer) => {
      const trackerPeerId = trackerPeerKey(trackerPeer);
      if (handledTrackerPeersRef.current.has(trackerPeerId)) {
        return;
      }
      handledTrackerPeersRef.current.add(trackerPeerId);

      probeTrackerPeer(trackerPeer, trackerPeerId, {
        partyId,
        getIdentity: () => optionsRef.current.getIdentity?.(),
        onHostFound: () => {
          if (isWebRTCConnectedRef.current || initiatedTrackersRef.current.has(trackerPeerId)) {
            return;
          }
          initiatedTrackersRef.current.add(trackerPeerId);
          if (candidatePeersRef.current.size >= MAX_CANDIDATES) {
            pendingPeerCandidatesRef.current.push(trackerPeer);
          } else {
            initiateConnection(trackerPeer, trackerPeerId);
          }
        },
      });
    },
    [partyId, initiateConnection],
  );

  const connect = useCallback(async () => {
    if (!partyId || trackerUrls.length === 0) return;

    cleanup();
    const attempt = ++connectAttemptRef.current;
    lastConnectAtRef.current = Date.now();

    try {
      updateStatus('Requesting permissions...', 'status-connecting');

      if (optionsRef.current.getMediaStream) {
        const stream = await optionsRef.current.getMediaStream();
        if (attempt !== connectAttemptRef.current) {
          // A newer connect() (or unmount) took over meanwhile; a second tracker client would
          // open duplicate connections to the host.
          stream?.getTracks().forEach((track) => track.stop());
          return;
        }
        mediaStreamRef.current = stream;
      }

      await awaitTurnRelay();
      if (attempt !== connectAttemptRef.current) return;
      updateStatus('Connecting to party...', 'status-connecting');

      const infoHash = stringToInfoHash(partyId);
      const peerId = generatePeerId();

      const validTrackers = filterTrackerUrlsForPage(trackerUrls);

      const trackerClient = new Client({
        infoHash,
        peerId,
        announce: validTrackers,
        port: 0,
        rtcConfig: {
          iceServers: getIceServers(),
        },
        numWant: 4,
      });

      trackerClientRef.current = trackerClient;

      trackerClient.on('peer', (trackerPeer) => {
        if (isWebRTCConnectedRef.current) return;
        const tpId = trackerPeer._id || trackerPeer.id;
        if (tpId === trackerClient.peerId) return;

        setupPeerConnection(trackerPeer);
      });

      trackerClient.on('error', (err) => {
        updateStatus(`Connection error: ${err.message}`, 'status-error');
      });

      trackerClient.start();

      const scheduleRediscovery = (attempt: number) => {
        discoveryTimerRef.current = setTimeout(() => {
          if (isWebRTCConnectedRef.current || trackerClientRef.current !== trackerClient) return;
          trackerClient.update();
          scheduleRediscovery(attempt + 1);
        }, discoveryRetryDelay(attempt));
      };
      scheduleRediscovery(0);
    } catch (err) {
      console.error('[WebRTCClient] Connect error:', err);
      updateStatus((err instanceof Error && err.message) || 'Failed to connect', 'status-error');
    }
  }, [partyId, trackerUrls, cleanup, updateStatus, setupPeerConnection]);

  const resendIdentity = useCallback(() => {
    if (peerRef.current?.connected) {
      sendIdentity(peerRef.current, optionsRef.current.getIdentity?.());
    }
  }, []);

  const sendData = useCallback((data: unknown) => {
    if (isWebRTCConnectedRef.current && peerRef.current?.connected) {
      try {
        peerRef.current.send(JSON.stringify(data));
        return true;
      } catch (e) {
        console.error('[WebRTCClient] Failed to send data:', e);
      }
    }
    return false;
  }, []);

  /** Registers a listener for every application message from the host; returns unsubscribe. */
  const addMessageListener = useCallback((listener: (message: TMessage) => void) => {
    const listeners = messageListenersRef.current;
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (autoConnect) {
      const timeout = setTimeout(() => {
        connect();
      }, 1000); // 1s delay on initial mount helps cleanup Previous tracks
      return () => clearTimeout(timeout);
    }
  }, [connect, autoConnect]);

  useRetryOnResume(autoConnect, isWebRTCConnectedRef, lastConnectAtRef, connectRef);

  // Sync refs with callbacks
  useEffect(() => {
    connectRef.current = connect;
    initiateConnectionRef.current = initiateConnection;
  }, [connect, initiateConnection]);

  // Cleanup on unmount
  useEffect(() => {
    return cleanup;
  }, [cleanup]);

  return {
    statusMessage,
    statusClassName,
    isConnected,
    sendData,
    addMessageListener,
    reconnect: connect,
    peer,
    resendIdentity,
  };
}
