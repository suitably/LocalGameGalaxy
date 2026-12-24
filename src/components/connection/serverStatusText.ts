import type { TFunction } from 'i18next';
import { serverHost } from '../../lib/companion/serverAddress';
import type { ServerProbe } from '../../lib/companion/serverProbe';
import type { ServerStatus } from './hooks/useServerStatus';

/** Why a server that was entered does not work, in plain words. */
export function probeMessage(
  t: TFunction,
  url: string,
  probe: Exclude<ServerProbe, { status: 'connected' }>,
): string {
  const host = serverHost(url);
  switch (probe.status) {
    case 'unauthorized':
      return t('server.status.unauthorized', { host });
    case 'error':
      return t('server.status.error', { host, code: probe.code });
    case 'timeout':
    case 'unreachable':
      return t('server.status.unreachable', { host });
  }
}

/** The one status line of the Nexumia server card. */
export function serverStatusText(t: TFunction, status: ServerStatus): string {
  switch (status.kind) {
    case 'checking':
      return t('server.status.checking');
    case 'none':
      return t('server.status.none');
    case 'local':
      return t('server.status.local');
    case 'connected': {
      const host = serverHost(status.url);
      return status.songs === null
        ? t('server.status.connected_plain', { host })
        : t('server.status.connected', { host, count: status.songs });
    }
    case 'failed':
      return probeMessage(t, status.url, status.probe);
  }
}
