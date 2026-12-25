import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildAllTrackers,
  filterActiveTrackers,
  isValidTrackerUrl,
  type AddTrackerResult,
  setTrackerPreference,
  usableBackendTrackerUrl,
} from './trackerLogic';
import { DEFAULT_PUBLIC_TRACKERS, type TrackerItem } from './trackerTypes';
import { storage, STORAGE_PREFIXES } from '../storage';
import { detectHelperSignaling, SIGNALING_DETECTED_EVENT } from './signalingSettings';
import { onCompanionSettingsChanged } from '../companion/companionSettingsEvents';
import { getSignalingUrl } from './signalingSettings';

/** Fired after a tracker setting was stored; every hook instance (settings page, host) re-reads. */
const TRACKERS_CHANGED_EVENT = 'lgg_tracker_config_changed';

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Persisted tracker configuration (custom URLs, per-URL enabled preferences) and its actions. */
export function useTrackerConfig(gameId: string) {
  const [trackerUrls, setTrackerUrls] = useState<string[]>(() => {
    return storage.getJson<string[]>(`${gameId}${STORAGE_PREFIXES.WEBRTC_TRACKER_URLS}`, []);
  });

  // Explicit user preferences per tracker URL (overriding default state)
  const [trackerPreferences, setTrackerPreferences] = useState<Record<string, boolean>>(() => {
    return storage.getJson<Record<string, boolean>>(
      `${gameId}${STORAGE_PREFIXES.WEBRTC_TRACKER_PREF}`,
      {},
    );
  });

  const [helperSettingsHash, setHelperSettingsHash] = useState(0);

  useEffect(() => {
    // The companion server may serve the tracker itself; every hook instance re-reads the settings
    // once that is known (SIGNALING_DETECTED_EVENT).
    const rereadSettings = () => setHelperSettingsHash((h) => h + 1);
    const handleSettingsUpdate = () => {
      rereadSettings();
      void detectHelperSignaling();
    };
    void detectHelperSignaling();
    window.addEventListener(SIGNALING_DETECTED_EVENT, rereadSettings);
    const unsubscribeSettings = onCompanionSettingsChanged(handleSettingsUpdate);
    window.addEventListener('server_connection_updated', handleSettingsUpdate);
    return () => {
      window.removeEventListener(SIGNALING_DETECTED_EVENT, rereadSettings);
      unsubscribeSettings();
      window.removeEventListener('server_connection_updated', handleSettingsUpdate);
    };
  }, []);

  // Self-hosted backend tracker URL if helper is enabled or custom signaling is configured;
  // null when this page cannot reach it (see usableBackendTrackerUrl)
  const backendTrackerUrl = useMemo(() => {
    return usableBackendTrackerUrl(getSignalingUrl(), {
      isSecure: window.location.protocol === 'https:',
      hostname: window.location.hostname,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- helperSettingsHash re-reads storage on settings events
  }, [helperSettingsHash]);

  // All available trackers with their classification and enabled/disabled status
  // When a custom backend is configured, free public trackers are deactivated by default per user request.
  const allTrackers = useMemo<TrackerItem[]>(() => {
    return buildAllTrackers({
      backendTrackerUrl,
      publicTrackers: DEFAULT_PUBLIC_TRACKERS,
      customTrackerUrls: trackerUrls,
      trackerPreferences,
    });
  }, [backendTrackerUrl, trackerPreferences, trackerUrls]);

  // Computed active tracker URLs: only those that are enabled
  const activeTrackerUrls = useMemo(() => filterActiveTrackers(allTrackers), [allTrackers]);

  const urlsKey = `${gameId}${STORAGE_PREFIXES.WEBRTC_TRACKER_URLS}`;
  const preferencesKey = `${gameId}${STORAGE_PREFIXES.WEBRTC_TRACKER_PREF}`;
  useEffect(() => {
    if (
      sameJson(storage.getJson(urlsKey, []), trackerUrls) &&
      sameJson(storage.getJson(preferencesKey, {}), trackerPreferences)
    )
      return;
    storage.setJson(urlsKey, trackerUrls);
    storage.setJson(preferencesKey, trackerPreferences);
    window.dispatchEvent(new Event(TRACKERS_CHANGED_EVENT));
  }, [trackerUrls, trackerPreferences, urlsKey, preferencesKey]);
  useEffect(() => {
    const reread = () => {
      const urls = storage.getJson<string[]>(urlsKey, []);
      const preferences = storage.getJson<Record<string, boolean>>(preferencesKey, {});
      setTrackerUrls((prev) => (sameJson(prev, urls) ? prev : urls));
      setTrackerPreferences((prev) => (sameJson(prev, preferences) ? prev : preferences));
    };
    window.addEventListener(TRACKERS_CHANGED_EVENT, reread);
    return () => window.removeEventListener(TRACKERS_CHANGED_EVENT, reread);
  }, [urlsKey, preferencesKey]);

  const toggleTrackerActive = useCallback(
    (url: string, enabled?: boolean) => {
      setTrackerPreferences((prev) => {
        const currentItem = allTrackers.find((t) => t.url === url);
        const currentEffective = currentItem ? currentItem.enabled : true;
        const newEnabled = enabled !== undefined ? enabled : !currentEffective;
        return setTrackerPreference(prev, url, newEnabled);
      });
    },
    [allTrackers],
  );

  const addTrackerUrl = useCallback(
    (url: string): AddTrackerResult => {
      const trimmed = url.trim();
      if (!isValidTrackerUrl(trimmed)) return 'invalid';
      const listed =
        trackerUrls.includes(trimmed) ||
        DEFAULT_PUBLIC_TRACKERS.includes(trimmed) ||
        trimmed === backendTrackerUrl;
      if (!listed) setTrackerUrls((prev) => [...prev, trimmed]);
      // Ensure the tracker is explicitly enabled, also a listed one that was switched off
      setTrackerPreferences((prev) => setTrackerPreference(prev, trimmed, true));
      return listed ? 'duplicate' : 'added';
    },
    [backendTrackerUrl, trackerUrls],
  );

  const removeTrackerUrl = useCallback(
    (url: string) => {
      if (DEFAULT_PUBLIC_TRACKERS.includes(url) || url === backendTrackerUrl) {
        // Default public or backend tracker: deactivate instead of deleting
        toggleTrackerActive(url, false);
      } else {
        setTrackerUrls((prev) => prev.filter((t) => t !== url));
        setTrackerPreferences((prev) => {
          const next = { ...prev };
          delete next[url];
          return next;
        });
      }
    },
    [backendTrackerUrl, toggleTrackerActive],
  );

  const restoreDefaultTrackers = useCallback(() => {
    setTrackerUrls([]);
    setTrackerPreferences({});
    storage.remove(`${gameId}_disabled_tracker_urls`);
  }, [gameId]);

  return {
    trackerUrls,
    allTrackers,
    activeTrackerUrls,
    toggleTrackerActive,
    addTrackerUrl,
    removeTrackerUrl,
    restoreDefaultTrackers,
  };
}
