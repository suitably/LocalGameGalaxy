import { useState, useCallback, useEffect } from 'react';
import { DEFAULT_CLIENT_ROLE } from '../logic/clientRoles';
import { clientRolesStore } from '../logic/clientRolesStore';
import type { ClientRole } from '../types';

export const useClientRoles = () => {
  const [roles, setRoles] = useState<Record<string, ClientRole>>(clientRolesStore.getAll);
  // A role also ends without this page: a phone that is new to the host starts as a guest
  useEffect(() => clientRolesStore.subscribe(() => setRoles(clientRolesStore.getAll())), []);

  const getRole = useCallback(
    (deviceId: string): ClientRole => {
      return roles[deviceId] || DEFAULT_CLIENT_ROLE;
    },
    [roles],
  );

  return { roles, getRole, setRole: clientRolesStore.setRole };
};
