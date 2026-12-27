import { useEffect, useState } from 'react';
import { companionRequest } from './companionHttp';
import { isHelperActive } from './companionSettings';
import { onServerConnectionChanged } from './companionSettingsEvents';

interface AuthMeResponse {
  allowManagement?: boolean;
}

/**
 * Whether the current companion-server key may change server settings
 * (directories, preferences, USDB credentials). Optimistic until known: the
 * server enforces the right with 403 anyway, this only hides dead controls.
 */
export function useServerCanManage(): boolean {
  const [canManage, setCanManage] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      if (!isHelperActive()) return;
      try {
        const me = await companionRequest<AuthMeResponse>('/api/auth/me');
        if (!cancelled) setCanManage(me?.allowManagement !== false);
      } catch {
        if (!cancelled) setCanManage(true);
      }
    };
    void refresh();
    const unsubscribe = onServerConnectionChanged(refresh);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  return canManage;
}
