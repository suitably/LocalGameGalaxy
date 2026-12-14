import { useEffect } from 'react';
import { storage } from '../lib/storage';
import { notifyCompanionSettingsChanged } from '../lib/companion/companionSettingsEvents';
import { normalizeServerUrl } from '../lib/url/safeUrl';

export interface ConnectionParams {
  /** A valid http(s) base URL, or null when none was given or it was rejected. */
  serverUrl: string | null;
  token: string | null;
  /** True when a server URL parameter was present but is not a plain http(s) URL. */
  rejectedServerUrl: boolean;
  /** True when any connection parameter was present (the address bar must be cleaned). */
  found: boolean;
  /** The query string without the connection parameters (`''` or `'?…'`). */
  remainingQuery: string;
}

/** Reads `serverUrl` / `helperUrl` / `server` and `token` / `apiKey` from a query string. */
export function readConnectionParams(search: string): ConnectionParams {
  const params = new URLSearchParams(search);
  const rawUrl = params.get('serverUrl') || params.get('helperUrl') || params.get('server');
  const rawToken = params.get('token') || params.get('apiKey');
  const serverUrl = rawUrl ? normalizeServerUrl(rawUrl) : null;
  for (const name of ['serverUrl', 'helperUrl', 'server', 'token', 'apiKey']) params.delete(name);
  const rest = params.toString();
  return {
    serverUrl,
    token: rawToken ? rawToken.trim() : null,
    rejectedServerUrl: Boolean(rawUrl) && !serverUrl,
    found: Boolean(rawUrl || rawToken),
    remainingQuery: rest ? `?${rest}` : '',
  };
}

/**
 * useServerUrlAutoConnect [ID: HOOK-SERVER-AUTO-CONNECT]
 *
 * Automatically inspects the URL query parameters on app initialization.
 * If `serverUrl` (or legacy `helperUrl` / `server`) and `token` (or `apiKey`) are present,
 * they are automatically saved into local storage, server connection is activated,
 * and the sensitive parameters are cleanly removed from the address bar.
 * A `serverUrl` that is not a plain http(s) URL is dropped without being stored.
 */
export function useServerUrlAutoConnect() {
  useEffect(() => {
    try {
      const found = readConnectionParams(window.location.search);
      if (!found.found) return;

      if (found.serverUrl) {
        storage.setHelperUrl(found.serverUrl);
        storage.setHelperActive(true);
      } else if (found.rejectedServerUrl) {
        console.warn('[AutoConnect] Ignored a server URL that is not http(s).');
      }
      if (found.token) storage.setHelperToken(found.token);

      // Clean URL in browser history without reloading
      const cleanUrl = `${window.location.pathname}${found.remainingQuery}${window.location.hash}`;
      window.history.replaceState({}, '', cleanUrl);

      // Dispatch events to notify active views and components
      window.dispatchEvent(new Event('server_connection_updated'));
      notifyCompanionSettingsChanged();
    } catch (e) {
      console.error('[AutoConnect] Failed to parse connection parameters from URL:', e);
    }
  }, []);
}
