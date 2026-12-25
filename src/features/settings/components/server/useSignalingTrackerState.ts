import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useAsyncResource } from '../../../../hooks/useAsyncResource';
import { useTrackerConfig } from '../../../../lib/webrtc';
import {
  getCustomSignalingUrl,
  getSignalingUrl,
  setSignalingUrl,
} from '../../../../lib/webrtc/signalingSettings';
import { notifyCompanionSettingsChanged } from '../../../../lib/companion/companionSettingsEvents';
import { isMixedContentBlocked } from '../../../../lib/companion/serverPairing';
import { trackerHealthUrl } from './trackerHealthUrl';

/** `unused`: nothing answers and no address was entered, which is the normal case. */
type SignalingHealthStatus = 'idle' | 'checking' | 'online' | 'offline' | 'unused';

interface SignalingHealth {
  status: SignalingHealthStatus;
  details: string;
  mixedContent?: boolean;
}

async function fetchSignalingHealth(): Promise<SignalingHealth> {
  const entered = getCustomSignalingUrl() !== '';
  const rawUrl = getSignalingUrl() || 'ws://localhost:8000';
  try {
    const healthUrl = trackerHealthUrl(rawUrl);
    // The browser would refuse to ask, so "no response" would say the wrong thing
    if (entered && isMixedContentBlocked(healthUrl, window.location.protocol)) {
      return { status: 'offline', details: '', mixedContent: true };
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(healthUrl, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      return {
        status: 'online',
        details: data.service ? `${data.service} (Uptime: ${data.uptime || 0}s)` : 'Online',
      };
    }
    return { status: entered ? 'offline' : 'unused', details: entered ? `HTTP ${res.status}` : '' };
  } catch {
    return { status: entered ? 'offline' : 'unused', details: '' };
  }
}

export function useSignalingTrackerState() {
  const { t } = useTranslation();
  const [customSignalingUrl, setCustomSignalingUrl] = useState(getCustomSignalingUrl);
  // A changed URL shows "idle" until the next check; the check itself is derived (#846).
  const [urlChanged, setUrlChanged] = useState(false);
  const health = useAsyncResource<SignalingHealth>(fetchSignalingHealth, {
    status: 'idle',
    details: '',
  });
  const { reload: reloadHealth } = health;
  const healthStatus: SignalingHealthStatus = health.loading
    ? 'checking'
    : urlChanged
      ? 'idle'
      : health.data.status;
  const healthDetails = health.loading
    ? t('settings.signaling_checking')
    : health.data.mixedContent
      ? t('server.pairing.mixed_content')
      : health.data.details ||
        (health.data.status === 'offline'
          ? t('settings.signaling_no_response')
          : health.data.status === 'unused'
            ? t('settings.signaling_unused')
            : '');

  // The lists the Melodiq host uses; it follows a change at once
  const trackers = useTrackerConfig('melodiq');

  const handleSignalingUrlChange = useCallback((url: string) => {
    setCustomSignalingUrl(url);
    setSignalingUrl(url.trim());
    setUrlChanged(true);
    // not the server connection: only the tracker lists have to follow
    notifyCompanionSettingsChanged({ signalingUrl: url });
  }, []);

  const checkSignalingHealth = useCallback(() => {
    setUrlChanged(false);
    return reloadHealth();
  }, [reloadHealth]);

  return {
    customSignalingUrl,
    handleSignalingUrlChange,
    healthStatus,
    healthDetails,
    checkSignalingHealth,
    ...trackers,
  };
}
