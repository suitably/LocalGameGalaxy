import { useState, useCallback } from 'react';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { DEFAULT_CLIENT_ROLE } from '../logic/clientRoles';
import { clientRolesStore } from '../logic/clientRolesStore';
import type { ClientRole } from '../types';

export const useClientRoles = () => {
  const [roles, setRoles] = useState<Record<string, ClientRole>>(clientRolesStore.getAll);

  const getRole = useCallback(
    (deviceId: string): ClientRole => {
      return roles[deviceId] || DEFAULT_CLIENT_ROLE;
    },
    [roles],
  );

  const setRole = useCallback((deviceId: string, role: ClientRole) => {
    clientRolesStore.setRole(deviceId, role); // notifies the roster broadcast
    const next = clientRolesStore.getAll();
    storage.setJson(STORAGE_KEYS.MELODIQ_CLIENT_ROLES, next);
    setRoles(next);
  }, []);

  return { roles, getRole, setRole };
};
