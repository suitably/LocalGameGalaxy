import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getHelperToken,
  getHelperUrl,
  isHelperActive,
  setHelperActive,
} from '../../../lib/companion/companionSettings';
import {
  notifyServerConnectionChanged,
  onServerConnectionChanged,
} from '../../../lib/companion/companionSettingsEvents';
import { parseServerInput } from '../../../lib/companion/serverAddress';
import {
  applyPairing,
  describeDevice,
  isMixedContentBlocked,
  redeemPairingCode,
} from '../../../lib/companion/serverPairing';
import { probeServer } from '../../../lib/companion/serverProbe';
import { normalizeServerUrl } from '../../../lib/url/safeUrl';
import { probeMessage } from '../serverStatusText';
import { savedConfigToken } from '../setup/setupToken';

const readStored = () => ({
  url: getHelperUrl(),
  token: getHelperToken(),
  enabled: isHelperActive(),
});

/** An address other than the stored server's, however it is written, without a token of its own. */
function namesNewServer(typed: string | null, storedUrl: string): boolean {
  const input = parseServerInput(typed ?? '');
  return input.kind === 'address' && !input.token && input.url !== normalizeServerUrl(storedUrl);
}

/**
 * Draft of the server connection. It is stored only once the server accepted it, so a typo never
 * replaces a connection that works. A field nobody typed in follows the stored value; what was
 * typed stays, whatever else changes on the page.
 */
export function useServerConnectForm(prefillAddress: boolean, onConnected: () => void) {
  const { t } = useTranslation();
  const [stored, setStored] = useState(readStored);
  const [addressDraft, setAddress] = useState<string | null>(null);
  const [tokenDraft, setToken] = useState<string | null>(null);
  const address = addressDraft ?? (prefillAddress ? stored.url : '');
  // Read on every render: the setup dialog on the same page may save another setup.
  const configToken = namesNewServer(addressDraft, stored.url) ? savedConfigToken() : '';
  const tokenFromConfig = tokenDraft === null && configToken !== '';
  const token = tokenDraft ?? (configToken || stored.token);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The setup wizard and pairing links store a connection of their own.
  useEffect(() => {
    const reload = () => setStored(readStored());
    return onServerConnectionChanged(reload);
  }, []);

  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** Returns the message to show, or null when there is none. */
  const tryConnect = async (): Promise<string | null> => {
    const before = readStored();
    /** An answer that comes after the form was closed or another server was connected is dropped. */
    const store = (url: string, key: string) => {
      const now = readStored();
      if (!mounted.current || now.url !== before.url || now.token !== before.token) return;
      applyPairing(url, key);
      onConnected();
    };
    const input = parseServerInput(address);
    if (input.kind === 'invalid') return t('server.connect.invalid_address');
    const withHint = (url: string, message: string) =>
      isMixedContentBlocked(url, window.location.protocol)
        ? t('server.pairing.mixed_content')
        : message;

    if (input.kind === 'pairing') {
      const { serverUrl } = input.request;
      const result = await redeemPairingCode(input.request, describeDevice(navigator.userAgent));
      if (result.status === 'paired') {
        store(serverUrl, result.token);
        return null;
      }
      return result.status === 'unreachable'
        ? withHint(serverUrl, t('server.pairing.unreachable', { url: serverUrl }))
        : t(`server.pairing.${result.status}`);
    }

    const key = input.token ?? token.trim();
    const probe = await probeServer(input.url, key);
    if (probe.status === 'connected') {
      store(input.url, key);
      return null;
    }
    const message = probeMessage(t, input.url, probe);
    return probe.status === 'unreachable' || probe.status === 'timeout'
      ? withHint(input.url, message)
      : message;
  };

  const connect = async () => {
    setBusy(true);
    setError(null);
    const message = await tryConnect();
    setBusy(false);
    setError(message);
  };

  const toggleEnabled = (next: boolean) => {
    setHelperActive(next);
    notifyServerConnectionChanged();
  };

  return {
    address,
    setAddress,
    token,
    setToken,
    /** The token field was filled from a saved or copied server setup; the form says so. */
    tokenFromConfig,
    enabled: stored.enabled,
    toggleEnabled,
    busy,
    error,
    connect,
  };
}
