import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { createLogger } from '../logger';
import { WebRTCHostManager } from './WebRTCHostManager';
import type { RemotePeerBase, WebRTCHostManagerCallbacks } from './WebRTCHostManager';
import { WebRTCHostContext, eraseHostContext } from './webRTCHostContextCore';
import { useRosterBroadcast } from './useRosterBroadcast';
import { useTrackerConfig } from './useTrackerConfig';
import { applyPeerConnected, applyPeerCreated, applyPeerUpdated } from './peerListUpdates';
import { storage, STORAGE_PREFIXES } from '../storage';
import { initialPartyId, randomPartyId } from './initialPartyId';
import { splitScreenPeers } from './logic/screenPeer';
import type { RosterRoleSource } from './logic/rosterBroadcast';

const log = createLogger('WebRTCHostProvider');

export interface WebRTCHostProviderProps<T extends RemotePeerBase, M extends WebRTCHostManager<T>> {
  children: React.ReactNode;
  gameId?: string; // Used for storage key isolation (e.g. 'melodiq')
  createManager: (
    partyId: string,
    trackerUrls: string[],
    callbacks: WebRTCHostManagerCallbacks<T>,
  ) => M;
  /** Use this party code (the lobby's room) instead of the stored one; it is not stored. */
  fixedPartyId?: string | null;
  /** Stops the manager: no phone or screen reaches this device until it is off again. */
  suspended?: boolean;
  /** Client roles for the roster sent to phones; without it they are read from storage. */
  rosterRoles?: RosterRoleSource;
}

export function WebRTCHostProvider<T extends RemotePeerBase, M extends WebRTCHostManager<T>>({
  children,
  gameId = 'generic',
  createManager,
  fixedPartyId = null,
  suspended = false,
  rosterRoles,
}: WebRTCHostProviderProps<T, M>) {
  const createManagerRef = useRef(createManager);
  useEffect(() => {
    createManagerRef.current = createManager;
  }, [createManager]);

  // 1. Configuration State (Persisted)
  const [partyId, setPartyId] = useState(() =>
    initialPartyId(fixedPartyId, storage.get(`${gameId}${STORAGE_PREFIXES.WEBRTC_PARTY_ID}`)),
  );

  const {
    trackerUrls,
    allTrackers,
    activeTrackerUrls,
    disabledTrackerUrls,
    toggleTrackerActive,
    addTrackerUrl,
    removeTrackerUrl,
    restoreDefaultTrackers,
  } = useTrackerConfig(gameId);

  // 2. Runtime State
  const [manager, setManager] = useState<M | null>(null);
  const [peers, setPeers] = useState<T[]>([]);

  // Active/Inactive peer tracking (persisted)
  const [activePeerIds, setActivePeerIds] = useState<string[]>(() => {
    return storage.getJson<string[]>(`${gameId}${STORAGE_PREFIXES.WEBRTC_ACTIVE_PEERS}`, []);
  });

  // Persist Config Changes
  useEffect(() => {
    if (!fixedPartyId) storage.set(`${gameId}${STORAGE_PREFIXES.WEBRTC_PARTY_ID}`, partyId);
  }, [partyId, gameId, fixedPartyId]);

  // Persist active peer IDs
  useEffect(() => {
    storage.setJson(`${gameId}${STORAGE_PREFIXES.WEBRTC_ACTIVE_PEERS}`, activePeerIds);
  }, [activePeerIds, gameId]);

  // 3. Manager Lifecycle
  const activeTrackersKey = activeTrackerUrls.join(',');
  useEffect(() => {
    // In a party room phones also come over the room's star, so no tracker is needed there
    if (suspended || !partyId || (activeTrackerUrls.length === 0 && !fixedPartyId)) return;

    let managerInstance: M | null = null;
    let isCleanedUp = false;

    log.debug(`[${gameId}] Scheduling Manager init...`);

    const timer = setTimeout(() => {
      if (isCleanedUp) return;

      log.debug(`[${gameId}] Initializing Manager with tracker URLs:`, {
        trackerUrls: activeTrackerUrls,
      });

      managerInstance = createManagerRef.current(partyId, activeTrackerUrls, {
        onPeerConnected: (
          peerId: string,
          name: string,
          hue?: number,
          connectionId?: string,
          deviceId?: string,
        ) => {
          setPeers((prev) => applyPeerConnected(prev, peerId, name, hue, connectionId, deviceId));
          setActivePeerIds((prev) => (prev.includes(peerId) ? prev : [...prev, peerId]));
        },
        onPeerDisconnected: (peerId: string) => {
          setPeers((prev) => prev.filter((p) => p.peerId !== peerId));
        },
        onPeerUpdated: (
          peerId: string,
          name: string,
          hue?: number,
          connectionId?: string,
          deviceId?: string,
        ) => {
          setPeers((prev) => applyPeerUpdated(prev, peerId, name, hue, connectionId, deviceId));
          setActivePeerIds((prev) => (prev.includes(peerId) ? prev : [...prev, peerId]));
        },
        onPeerCreated: (peerId: string, remotePeer: T) => {
          setPeers((prev) => applyPeerCreated(prev, peerId, remotePeer));
        },
        onPeerRemoved: (peerId: string, _remotePeer: T) => {
          setPeers((prev) => prev.filter((p) => p.peerId !== peerId));
        },
        onMessage: (peerId, data) => {
          if (data.type === 'roster.toggle') {
            setActivePeerIds((prev) =>
              prev.includes(peerId) ? prev.filter((id) => id !== peerId) : [...prev, peerId],
            );
          }
        },
      });

      managerInstance
        .start()
        .catch((err) =>
          console.error(`[WebRTCHostProvider:${gameId}] Failed to start manager:`, err),
        );
      setManager(managerInstance);
    }, 500);

    return () => {
      isCleanedUp = true;
      clearTimeout(timer);
      if (managerInstance) {
        log.debug(`[${gameId}] Cleaning up Manager`);
        managerInstance.stop();
        setManager(null);
        setPeers([]);
      }
    };
  }, [partyId, activeTrackersKey, gameId, fixedPartyId, suspended]);

  // 4. Actions
  const regeneratePartyId = useCallback(() => {
    if (!fixedPartyId) setPartyId(randomPartyId());
  }, [fixedPartyId]);

  const togglePeerActive = useCallback((peerId: string) => {
    setActivePeerIds((prev) =>
      prev.includes(peerId) ? prev.filter((id) => id !== peerId) : [...prev, peerId],
    );
  }, []);

  // Computed: screens (a TV that only shows the game) never count as players
  const { players, screens: screenPeers } = useMemo(() => splitScreenPeers(peers), [peers]);
  const activePeers = useMemo(
    () => players.filter((p) => activePeerIds.includes(p.peerId)),
    [players, activePeerIds],
  );
  const inactivePeers = useMemo(
    () => players.filter((p) => !activePeerIds.includes(p.peerId)),
    [players, activePeerIds],
  );

  useRosterBroadcast(manager, activePeers, rosterRoles);

  return (
    <WebRTCHostContext.Provider
      value={eraseHostContext({
        manager,
        peers: players,
        screenPeers,
        activePeers,
        inactivePeers,
        togglePeerActive,
        partyId,
        regeneratePartyId,
        trackerUrls,
        activeTrackerUrls,
        disabledTrackerUrls,
        allTrackers,
        toggleTrackerActive,
        addTrackerUrl,
        removeTrackerUrl,
        restoreDefaultTrackers,
      })}
    >
      {children}
    </WebRTCHostContext.Provider>
  );
}
