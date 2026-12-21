import { useEffect } from 'react';
import { notifyCompanionSettingsChanged } from '../lib/companion/companionSettingsEvents';
import { normalizeServerUrl } from '../lib/url/safeUrl';
import { setHelperActive, setHelperToken, setHelperUrl } from '../lib/companion/companionSettings';

/**
 * useServerUrlAutoConnect [ID: HOOK-SERVER-AUTO-CONNECT]
 *
 * Automatically inspects the URL query parameters on app initialization.
 * If `serverUrl` (or legacy `helperUrl` / `server`) and `token` (or `apiKey`) are present,
 * they are automatically saved into local storage, server connection is activated,
 * and the sensitive parameters are cleanly removed from the address bar.
 * A server URL that is not a plain http(s) URL is dropped without being stored.
 */
export function useServerUrlAutoConnect() {
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      let updated = false;

      const serverUrl = params.get('serverUrl') || params.get('helperUrl') || params.get('server');
      const token = params.get('token') || params.get('apiKey');

      if (serverUrl) {
        const cleanUrl = normalizeServerUrl(serverUrl);
        if (cleanUrl) {
          setHelperUrl(cleanUrl);
          setHelperActive(true);
        } else {
          console.warn('[AutoConnect] Ignored a server URL that is not http(s).');
        }
        params.delete('serverUrl');
        params.delete('helperUrl');
        params.delete('server');
        updated = true;
      }

      if (token) {
        const cleanToken = token.trim();
        setHelperToken(cleanToken);
        params.delete('token');
        params.delete('apiKey');
        updated = true;
      }

      if (updated) {
        // Clean URL in browser history without reloading
        const remainingQuery = params.toString() ? `?${params.toString()}` : '';
        const cleanUrl = `${window.location.pathname}${remainingQuery}${window.location.hash}`;
        window.history.replaceState({}, '', cleanUrl);

        // Dispatch events to notify active views and components
        window.dispatchEvent(new Event('server_connection_updated'));
        notifyCompanionSettingsChanged();
      }
    } catch (e) {
      console.error('[AutoConnect] Failed to parse connection parameters from URL:', e);
    }
  }, []);
}
