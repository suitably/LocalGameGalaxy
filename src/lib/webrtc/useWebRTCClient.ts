import { useEffect, useRef, useState, useCallback } from 'react';
import type { RtcPeer } from './rtcPeer';
import Client from 'bittorrent-tracker';
import { awaitTurnRelay, getIceServers } from './iceServers';
import { destroyPeers, RECONNECT_DELAY_MS, startCandidatePeer } from './clientCandidatePeer';
import {
  filterTrackerUrlsForPage,
  generatePeerId,
  stringToInfoHash,
  type WireMessage,
} from './trackerProtocol';
import type { TrackerPeer } from './trackerTypes';
import { runMessageHandler } from './logic/messageHandlers';
import { trackerPeerKey } from './logic/messageRouting';
import { probeTrackerPeer } from './clientDiscovery';
import { useRetryOnResume } from './useRetryOnResume';
import { usePhoneProof, type PhoneProofOptions } from './usePhoneProof';
import { discoveryRetryDelay } from './discoveryRetry';

const MAX_CANDIDATES = 4;

/**
 * Where a phone is on its way to the host. `reconnecting`: it had reached the host of this party
 * before. `failed`: the search could not start and does not go on by itself. Screens turn it into
 * a translated text; the technical reason only goes to the console.
 */
export type HostLinkStatus = 'connecting' | 'connected' | 'reconnecting' | 'failed';

/**
 * Options for configuring the WebRTC Client hook.
 */
export interface WebRTCClientOptions<
  TMessage extends WireMessage = WireMessage,
> extends PhoneProofOptions {
  /** Callback triggered when a data channel message is received from the host. */
  onMessage?: (message: TMessage) => void;
  /** Whether to automatically connect to the party on mount or when partyId changes. */
  autoConnect?: boolean;
  /** The host left this party for another code; `followMovedHost` goes there. */
  onHostMoved?: (partyId: string) => void;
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
  const { autoConnect = true } = options;
  /** `autoConnect` with its default applied; `optionsRef` holds it as the caller passed it. */
  const autoConnectRef = useRef(autoConnect);
  useEffect(() => {
    optionsRef.current = options;
    autoConnectRef.current = autoConnect;
  }, [options, autoConnect]);

  const [failed, setFailed] = useState(false);
  /** The party whose host this phone has reached, also after the connection is lost. */
  const [reachedParty, setReachedParty] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [peer, setPeer] = useState<RtcPeer | null>(null);

  const peerRef = useRef<RtcPeer | null>(null);
  const trackerClientRef = useRef<Client | null>(null);

  const handledTrackerPeersRef = useRef<Set<string>>(new Set());
  const candidatePeersRef = useRef<Set<RtcPeer>>(new Set());
  const pendingPeerCandidatesRef = useRef<TrackerPeer[]>([]);
  const isWebRTCConnectedRef = useRef<boolean>(false);
  const connectRef = useRef<(() => Promise<void>) | undefined>(undefined);
  const initiateConnectionRef = useRef<
    ((trackerPeer: TrackerPeer, trackerPeerId: string) => void) | undefined
  >(undefined);

  const initiatedTrackersRef = useRef<Set<string>>(new Set());
  const discoveryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Unmounted: `connect` does nothing anymore, nobody would clean up after it. */
  const disposedRef = useRef(false);
  /** Counts connect() calls; an attempt that was overtaken while waiting for the TURN relay stops. */
  const connectAttemptRef = useRef(0);
  const lastConnectAtRef = useRef(0);
  const { ownRef, loadProof, identify } = usePhoneProof(optionsRef);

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
    clearTimeout(reconnectTimerRef.current);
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

    handledTrackerPeersRef.current.clear();
    initiatedTrackersRef.current.clear();
    destroyPeers(candidatePeersRef.current);
    isWebRTCConnectedRef.current = false;
    setIsConnected(false);
    setFailed(false);
    pendingPeerCandidatesRef.current = [];
  }, [stopDiscoveryRetry]);

  const processNextPendingPeer = useCallback((trackerPeerId: string) => {
    handledTrackerPeersRef.current.delete(trackerPeerId); // allow retry just in case it was cleaned up
    initiatedTrackersRef.current.delete(trackerPeerId);
    if (candidatePeersRef.current.size >= MAX_CANDIDATES) return;
    const nextPeer = pendingPeerCandidatesRef.current.shift();
    if (nextPeer) initiateConnectionRef.current?.(nextPeer, trackerPeerKey(nextPeer));
  }, []);

  const initiateConnection = useCallback(
    (trackerPeer: TrackerPeer, trackerPeerId: string) => {
      startCandidatePeer(trackerPeer, trackerPeerId, {
        isConnected: () => isWebRTCConnectedRef.current,
        activePeer: () => peerRef.current,
        certificate: ownRef.current.certificate,
        candidates: candidatePeersRef.current,
        onAppMessage: (message) => {
          const appMessage = message as TMessage;
          const run = (handler: () => void) =>
            runMessageHandler('WebRTCClient', message.type, handler);
          run(() => optionsRef.current.onMessage?.(appMessage));
          for (const listener of [...messageListenersRef.current]) run(() => listener(appMessage));
        },
        onWon: (peer, tracker) => {
          // A late `host_hello` can win while the reconnect still waits.
          clearTimeout(reconnectTimerRef.current);
          isWebRTCConnectedRef.current = true;
          setIsConnected(true);
          peerRef.current = peer;
          setPeer(peer);
          setReachedParty(partyId);

          identify(peer, tracker);

          candidatePeersRef.current.delete(peer);
          destroyPeers(candidatePeersRef.current);
          pendingPeerCandidatesRef.current = [];
          leaveSwarm();
        },
        onLost: (error) => {
          isWebRTCConnectedRef.current = false;
          setIsConnected(false);
          if (error) console.warn('[WebRTCClient] Connection lost:', error);

          // `cleanup` clears the timer: on unmount, autoConnect off, another party or a new search.
          if (autoConnectRef.current) {
            reconnectTimerRef.current = setTimeout(
              () => void connectRef.current?.(),
              RECONNECT_DELAY_MS,
            );
          }
        },
        onEnded: processNextPendingPeer,
      });
    },
    [partyId, processNextPendingPeer, leaveSwarm, ownRef, identify],
  );

  const setupPeerConnection = useCallback(
    (trackerPeer: TrackerPeer) => {
      const trackerPeerId = trackerPeerKey(trackerPeer);
      if (handledTrackerPeersRef.current.has(trackerPeerId)) {
        return;
      }
      handledTrackerPeersRef.current.add(trackerPeerId);

      // A channel that is gone neither waits for its turn nor keeps the same host, found again
      // through another channel, from being tried. One of an earlier search has no say.
      const search = connectAttemptRef.current;
      trackerPeer.once('close', () => {
        if (search !== connectAttemptRef.current) return;
        handledTrackerPeersRef.current.delete(trackerPeerId);
        initiatedTrackersRef.current.delete(trackerPeerId);
        const waiting = pendingPeerCandidatesRef.current;
        pendingPeerCandidatesRef.current = waiting.filter((other) => other !== trackerPeer);
      });

      probeTrackerPeer(trackerPeer, trackerPeerId, {
        partyId,
        getIdentity: () => optionsRef.current.getIdentity?.(),
        onHostMoved: (movedTo) => {
          if (!isWebRTCConnectedRef.current) optionsRef.current.onHostMoved?.(movedTo);
        },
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
    if (disposedRef.current || !partyId || trackerUrls.length === 0) return;

    cleanup();
    const attempt = ++connectAttemptRef.current;
    lastConnectAtRef.current = Date.now();

    try {
      const [own] = await Promise.all([loadProof(partyId), awaitTurnRelay()]);
      if (attempt !== connectAttemptRef.current) return;
      ownRef.current = own;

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
        // The search goes on: `scheduleRediscovery` asks again
        console.warn('[WebRTCClient] Tracker error:', err);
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
      setFailed(true);
    }
  }, [partyId, trackerUrls, cleanup, setupPeerConnection, ownRef, loadProof]);

  const resendIdentity = useCallback(() => {
    if (peerRef.current?.connected) identify(peerRef.current);
  }, [identify]);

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
      return () => {
        clearTimeout(timeout);
        cleanup(); // switched off (or another party): let go of the old connection
      };
    }
  }, [connect, autoConnect, cleanup]);

  useRetryOnResume(autoConnect, isWebRTCConnectedRef, lastConnectAtRef, connectRef);

  // Sync refs with callbacks
  useEffect(() => {
    connectRef.current = connect;
    initiateConnectionRef.current = initiateConnection;
  }, [connect, initiateConnection]);

  // Cleanup on unmount
  useEffect(() => {
    disposedRef.current = false; // StrictMode mounts twice
    return () => {
      disposedRef.current = true;
      cleanup();
    };
  }, [cleanup]);

  const searching: HostLinkStatus =
    partyId !== null && reachedParty === partyId ? 'reconnecting' : 'connecting';
  const status: HostLinkStatus = isConnected ? 'connected' : failed ? 'failed' : searching;

  return {
    status,
    isConnected,
    sendData,
    addMessageListener,
    reconnect: connect,
    peer,
    resendIdentity,
  };
}
