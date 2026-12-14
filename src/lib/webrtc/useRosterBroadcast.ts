import { useEffect } from 'react';
import type { RemotePeerBase, WebRTCHostManager } from './WebRTCHostManager';
import { startRosterBroadcast, type RosterRoleSource } from './logic/rosterBroadcast';

/**
 * Broadcasts the active-peer roster whenever the peers change. With a `rosterRoles` source the
 * roles come from it and its notifications re-broadcast; without one every peer is a guest.
 */
export function useRosterBroadcast<T extends RemotePeerBase>(
  manager: WebRTCHostManager<T> | null,
  activePeers: T[],
  rosterRoles?: RosterRoleSource,
) {
  useEffect(() => {
    if (!manager) return;
    return startRosterBroadcast(manager, activePeers, rosterRoles);
  }, [manager, activePeers, rosterRoles]);
}
