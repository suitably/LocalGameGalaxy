import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { createLogger } from '../logger';
import { WebRTCHostManager } from './WebRTCHostManager';
import type { RemotePeerBase, WebRTCHostManagerCallbacks } from './WebRTCHostManager';
import { WebRTCHostContext, eraseHostContext } from './webRTCHostContextCore';
import { useRosterBroadcast } from './useRosterBroadcast';
import { useTrackerConfig } from './useTrackerConfig';
import { storage, STORAGE_PREFIXES } from '../storage';
import {
  noHostPeers,
  takesPart,
  withoutPeer,
  withPeerConnected,
  withPeerCreated,
  withPeerToggled,
  withPeerUpdated,
  type HostPeers,
} from './logic/hostPeers';
import { splitScreenPeers } from './logic/screenPeer';
import type { RosterRoleSource } from './logic/rosterBroadcast';

const log = createLogger('WebRTCHostProvider');

export interface WebRTCHostProviderProps<T extends RemotePeerBase, M extends WebRTCHostManager<T>> {
  children: React.ReactNode;
  gameId?: string; // Used for storage key isolation (e.g. 'melodiq')
  /** The code phones and screens find this host under; the game decides it. */
  partyId: string;
  /** Codes this host used before: phones that still have one are sent to `partyId`. */
  formerPartyIds?: string[];
  createManager: (
    partyId: string,
    trackerUrls: string[],
    callbacks: WebRTCHostManagerCallbacks<T>,
  ) => M;
  /** Stops the manager: no phone or screen reaches this device until it is off again. */
  suspended?: boolean;
  /** Client roles for the roster sent to phones; without it they are read from storage. */
  rosterRoles?: RosterRoleSource;
}

export function WebRTCHostProvider<T extends RemotePeerBase, M extends WebRTCHostManager<T>>({
  children,
  gameId = 'generic',
  partyId,
  formerPartyIds = [],
  createManager,
  suspended = false,
  rosterRoles,
}: WebRTCHostProviderProps<T, M>) {
  const createManagerRef = useRef(createManager);
  useEffect(() => {
    createManagerRef.current = createManager;
  }, [createManager]);

  const { activeTrackerUrls } = useTrackerConfig(gameId);

  // 1. Runtime State
  const [manager, setManager] = useState<M | null>(null);
  const [hostPeers, setHostPeers] = useState<HostPeers<T>>(noHostPeers);

  // Until #1458 the ids of every connection ever made were stored here; nothing reads them
  useEffect(() => {
    storage.remove(`${gameId}${STORAGE_PREFIXES.WEBRTC_ACTIVE_PEERS_LEGACY}`);
  }, [gameId]);

  // 2. Manager Lifecycle
  const activeTrackersKey = activeTrackerUrls.join(',');
  const formerKey = formerPartyIds.join(',');
  useEffect(() => {
    // Also without a tracker: in a party room phones come over the room's star
    if (suspended || !partyId) return;

    let managerInstance: M | null = null;
    let isCleanedUp = false;

    log.debug(`[${gameId}] Scheduling Manager init...`);

    const timer = setTimeout(() => {
      if (isCleanedUp) return;

      log.debug(`[${gameId}] Initializing Manager with tracker URLs:`, {
        trackerUrls: activeTrackerUrls,
      });

      managerInstance = createManagerRef.current(partyId, activeTrackerUrls, {
        onPeerConnected: (...event) => setHostPeers((prev) => withPeerConnected(prev, ...event)),
        onPeerDisconnected: (peerId) => setHostPeers((prev) => withoutPeer(prev, peerId)),
        onPeerUpdated: (...event) => setHostPeers((prev) => withPeerUpdated(prev, ...event)),
        onPeerCreated: (peerId, peer) =>
          setHostPeers((prev) => withPeerCreated(prev, peerId, peer)),
        onPeerRemoved: (peerId) => setHostPeers((prev) => withoutPeer(prev, peerId)),
        onMessage: (peerId, data) => {
          if (data.type === 'roster.toggle') {
            setHostPeers((prev) => withPeerToggled(prev, peerId));
          }
        },
      });

      managerInstance
        .start(formerKey ? formerKey.split(',') : [])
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
        setHostPeers(noHostPeers());
      }
    };
  }, [partyId, formerKey, activeTrackersKey, gameId, suspended]);

  // 3. Actions
  const togglePeerActive = useCallback((peerId: string) => {
    setHostPeers((prev) => withPeerToggled(prev, peerId));
  }, []);

  // Computed: screens (a TV that only shows the game) never count as players
  const { players, screens: screenPeers } = useMemo(
    () => splitScreenPeers(hostPeers.peers),
    [hostPeers.peers],
  );
  const activePeers = useMemo(
    () => players.filter((p) => takesPart(hostPeers, p)),
    [players, hostPeers],
  );
  const inactivePeers = useMemo(
    () => players.filter((p) => !takesPart(hostPeers, p)),
    [players, hostPeers],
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
        activeTrackerUrls,
      })}
    >
      {children}
    </WebRTCHostContext.Provider>
  );
}
