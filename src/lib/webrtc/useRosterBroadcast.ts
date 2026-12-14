import { useCallback, useEffect } from 'react';
import type { RemotePeerBase, WebRTCHostManager } from './WebRTCHostManager';
import { storage, STORAGE_KEYS } from '../storage';
import { buildRoster, startRosterBroadcast, type RosterRoleSource } from './logic/rosterBroadcast';

/**
 * Broadcasts the active-peer roster (with client roles) whenever peers or roles change.
 * With a `rosterRoles` source the roles come from it and its notifications re-broadcast;
 * without one the roles are read from storage and the `melodiq_roles_updated` event re-broadcasts.
 */
export function useRosterBroadcast<T extends RemotePeerBase>(
  manager: WebRTCHostManager<T> | null,
  activePeers: T[],
  rosterRoles?: RosterRoleSource,
) {
  const broadcastStoredRoster = useCallback(() => {
    if (manager) {
      const parsedRoles = storage.getJson<Record<string, string>>(
        STORAGE_KEYS.MELODIQ_CLIENT_ROLES,
        {},
      );
      manager.broadcast({
        type: 'roster.update',
        roster: buildRoster(activePeers, (p) => (p.deviceId ? parsedRoles[p.deviceId] : undefined)),
      });
    }
  }, [activePeers, manager]);

  useEffect(() => {
    if (!manager) return;
    if (rosterRoles) return startRosterBroadcast(manager, activePeers, rosterRoles);
    broadcastStoredRoster();
    const handler = () => broadcastStoredRoster();
    window.addEventListener('melodiq_roles_updated', handler);
    return () => window.removeEventListener('melodiq_roles_updated', handler);
  }, [manager, activePeers, rosterRoles, broadcastStoredRoster]);
}
