import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getHelperToken,
  getHelperUrl,
  isHelperActive,
  setHelperActive,
} from '../../../lib/companion/companionSettings';
import { notifyCompanionSettingsChanged } from '../../../lib/companion/companionSettingsEvents';
import { parseServerInput } from '../../../lib/companion/serverAddress';
import {
  applyPairing,
  describeDevice,
  isMixedContentBlocked,
  redeemPairingCode,
} from '../../../lib/companion/serverPairing';
import { probeServer } from '../../../lib/companion/serverProbe';
import { probeMessage } from '../serverStatusText';

/**
 * Draft of the server connection. It is stored only once the server accepted it, so a typo never
 * replaces a connection that works.
 */
export function useServerConnectForm(prefillAddress: boolean, onConnected: () => void) {
  const { t } = useTranslation();
  const [address, setAddress] = useState(() => (prefillAddress ? getHelperUrl() : ''));
  const [token, setToken] = useState(getHelperToken);
  const [enabled, setEnabled] = useState(isHelperActive);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The setup wizard and pairing links store a connection of their own.
  useEffect(() => {
    const reload = () => {
      if (prefillAddress) setAddress(getHelperUrl());
      setToken(getHelperToken());
      setEnabled(isHelperActive());
    };
    window.addEventListener('server_connection_updated', reload);
    return () => window.removeEventListener('server_connection_updated', reload);
  }, [prefillAddress]);

  /** Returns the message to show, or null when the connection is stored. */
  const tryConnect = async (): Promise<string | null> => {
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
        applyPairing(serverUrl, result.token);
        return null;
      }
      return result.status === 'unreachable'
        ? withHint(serverUrl, t('server.pairing.unreachable', { url: serverUrl }))
        : t(`server.pairing.${result.status}`);
    }

    const key = input.token ?? token.trim();
    const probe = await probeServer(input.url, key);
    if (probe.status === 'connected') {
      applyPairing(input.url, key);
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
    if (message === null) onConnected();
  };

  const toggleEnabled = (next: boolean) => {
    setHelperActive(next);
    notifyCompanionSettingsChanged();
    window.dispatchEvent(new Event('server_connection_updated'));
  };

  return { address, setAddress, token, setToken, enabled, toggleEnabled, busy, error, connect };
}
