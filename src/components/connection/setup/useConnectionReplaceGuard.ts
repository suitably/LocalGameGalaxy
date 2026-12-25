/** Asks before the setup wizard replaces a server connection that works. */
import { useCallback, useState } from 'react';
import {
  getHelperToken,
  getHelperUrl,
  hasStoredServer,
} from '../../../lib/companion/companionSettings';
import { probeServer } from '../../../lib/companion/serverProbe';

export interface ConnectionReplaceGuard {
  /** Runs `apply`; first asks when it would replace a stored server that answers. */
  guard: (next: { url: string; token: string }, apply: () => void) => Promise<void>;
  /** The address about to be replaced while the question is open, else null. */
  replacing: string | null;
  accept: () => void;
  cancel: () => void;
}

export function useConnectionReplaceGuard(): ConnectionReplaceGuard {
  const [pending, setPending] = useState<{ url: string; apply: () => void } | null>(null);

  const guard = useCallback(async (next: { url: string; token: string }, apply: () => void) => {
    const url = getHelperUrl();
    const token = getHelperToken();
    const changes = url.replace(/\/+$/, '') !== next.url || token !== next.token;
    if (changes && hasStoredServer() && (await probeServer(url, token)).status === 'connected') {
      setPending({ url, apply });
      return;
    }
    apply();
  }, []);

  const accept = () => {
    pending?.apply();
    setPending(null);
  };

  return {
    guard,
    replacing: pending?.url ?? null,
    accept,
    cancel: () => setPending(null),
  };
}
