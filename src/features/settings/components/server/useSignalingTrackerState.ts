import { useState, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useAsyncResource } from '../../../../hooks/useAsyncResource';
import { storage } from '../../../../lib/storage';
import {
  buildAllTrackers,
  filterActiveTrackers,
  setTrackerPreference,
} from '../../../../lib/webrtc/trackerLogic';
import { DEFAULT_PUBLIC_TRACKERS, type TrackerItem } from '../../../../lib/webrtc';

type SignalingHealthStatus = 'idle' | 'checking' | 'online' | 'offline';

interface SignalingHealth {
  status: SignalingHealthStatus;
  details: string;
}

async function fetchSignalingHealth(): Promise<SignalingHealth> {
  const rawUrl = storage.getSignalingUrl() || 'ws://localhost:8000';
  try {
    const parsed = new URL(rawUrl.replace(/^wss?:/i, 'http:'));
    const healthUrl = `${parsed.protocol}//${parsed.hostname}${parsed.port ? `:${parsed.port}` : ''}/health`;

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
    return { status: 'offline', details: `HTTP ${res.status}` };
  } catch {
    return { status: 'offline', details: '' };
  }
}

export function useSignalingTrackerState() {
  const { t } = useTranslation();
  const [customSignalingUrl, setCustomSignalingUrl] = useState(() => storage.getSignalingUrl());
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
    ? t('settings.signaling_checking', 'Checking status…')
    : health.data.details ||
      (health.data.status === 'offline'
        ? t('settings.signaling_no_response', 'No response (server offline or unreachable)')
        : '');

  const [trackerUrls, setTrackerUrls] = useState<string[]>(() => {
    return storage.getJson<string[]>('global_tracker_urls', []);
  });

  const [trackerPreferences, setTrackerPreferences] = useState<Record<string, boolean>>(() => {
    return storage.getJson<Record<string, boolean>>('global_tracker_preferences', {});
  });

  const backendTrackerUrl = useMemo(() => {
    return storage.getSignalingUrl() || null;
  }, [customSignalingUrl]);

  const allTrackers = useMemo<TrackerItem[]>(() => {
    return buildAllTrackers({
      backendTrackerUrl,
      publicTrackers: DEFAULT_PUBLIC_TRACKERS,
      customTrackerUrls: trackerUrls,
      trackerPreferences,
    });
  }, [backendTrackerUrl, trackerUrls, trackerPreferences]);

  const activeTrackerUrls = useMemo(() => {
    return filterActiveTrackers(allTrackers);
  }, [allTrackers]);

  const handleSignalingUrlChange = useCallback((url: string) => {
    setCustomSignalingUrl(url);
    storage.setSignalingUrl(url.trim());
    setUrlChanged(true);
    window.dispatchEvent(new Event('server_connection_updated'));
  }, []);

  const toggleTrackerActive = useCallback(
    (url: string, enabled?: boolean) => {
      const target = allTrackers.find((t) => t.url === url);
      const newActive = enabled !== undefined ? enabled : !target?.enabled;
      setTrackerPreferences((prev) => {
        const next = setTrackerPreference(prev, url, newActive);
        storage.setJson('global_tracker_preferences', next);
        return next;
      });
    },
    [allTrackers],
  );

  const addTrackerUrl = useCallback(
    (url: string) => {
      const trimmed = url.trim();
      if (!trimmed || trackerUrls.includes(trimmed)) return;
      const next = [...trackerUrls, trimmed];
      setTrackerUrls(next);
      storage.setJson('global_tracker_urls', next);
    },
    [trackerUrls],
  );

  const removeTrackerUrl = useCallback(
    (url: string) => {
      const next = trackerUrls.filter((u) => u !== url);
      setTrackerUrls(next);
      storage.setJson('global_tracker_urls', next);
    },
    [trackerUrls],
  );

  const restoreDefaultTrackers = useCallback(() => {
    setTrackerUrls([]);
    setTrackerPreferences({});
    storage.remove('global_tracker_urls');
    storage.remove('global_tracker_preferences');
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
    allTrackers,
    activeTrackerUrls,
    trackerUrls,
    toggleTrackerActive,
    addTrackerUrl,
    removeTrackerUrl,
    restoreDefaultTrackers,
  };
}
