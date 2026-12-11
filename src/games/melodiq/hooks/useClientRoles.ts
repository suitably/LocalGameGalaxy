import { useState, useCallback } from 'react';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { DEFAULT_CLIENT_ROLE, readRoles } from '../logic/clientRoles';
import type { ClientRole } from '../types';

export const useClientRoles = () => {
  const [roles, setRoles] = useState<Record<string, ClientRole>>(readRoles);

  const getRole = useCallback(
    (deviceId: string): ClientRole => {
      return roles[deviceId] || DEFAULT_CLIENT_ROLE;
    },
    [roles],
  );

  const setRole = useCallback((deviceId: string, role: ClientRole) => {
    setRoles((prev) => {
      const next = { ...prev, [deviceId]: role };
      storage.setJson(STORAGE_KEYS.MELODIQ_CLIENT_ROLES, next);
      // Trigger a global event so WebRTCHostContext can broadcast the updated roles
      window.dispatchEvent(new CustomEvent('melodiq_roles_updated', { detail: next }));
      return next;
    });
  }, []);

  return { roles, getRole, setRole };
};
