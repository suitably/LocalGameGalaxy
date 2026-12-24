import { useEffect } from 'react';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import {
  getHelperToken,
  getHelperUrl,
  hasStoredServer,
  isHelperActive,
} from '../../../lib/companion/companionSettings';
import { probeServer, type ServerProbe } from '../../../lib/companion/serverProbe';

export type ServerStatus =
  | { kind: 'checking' }
  /** No server was set up here, or its use is switched off. Nothing is wrong. */
  | { kind: 'none' }
  /** Nothing was set up, but a server on this device answers and wants a token. */
  | { kind: 'local'; url: string }
  | { kind: 'connected'; url: string; songs: number | null }
  /** The server a person set up does not work. */
  | { kind: 'failed'; url: string; probe: Exclude<ServerProbe, { status: 'connected' }> };

/** Turns the stored connection and the server's answer into what the settings show. */
function toServerStatus(url: string, stored: boolean, probe: ServerProbe): ServerStatus {
  if (probe.status === 'connected') return { kind: 'connected', url, songs: probe.songs };
  if (stored) return { kind: 'failed', url, probe };
  return probe.status === 'unauthorized' ? { kind: 'local', url } : { kind: 'none' };
}

async function loadServerStatus(): Promise<ServerStatus> {
  if (!isHelperActive()) return { kind: 'none' };
  const url = getHelperUrl();
  return toServerStatus(url, hasStoredServer(), await probeServer(url, getHelperToken()));
}

/** State of the companion server; asked again whenever the connection changes. */
export function useServerStatus(): ServerStatus {
  const { data, reload } = useAsyncResource<ServerStatus>(loadServerStatus, { kind: 'checking' });
  useEffect(() => {
    const refresh = () => void reload();
    window.addEventListener('server_connection_updated', refresh);
    return () => window.removeEventListener('server_connection_updated', refresh);
  }, [reload]);
  return data;
}
