import { storage, STORAGE_PREFIXES } from '../storage';
import { getSignalingUrl } from './signalingSettings';
import { buildAllTrackers, filterActiveTrackers, usableBackendTrackerUrl } from './trackerLogic';

/** The companion server's tracker as this page can use it, or null. */
export const pageBackendTrackerUrl = (): string | null =>
  usableBackendTrackerUrl(getSignalingUrl(), {
    isSecure: window.location.protocol === 'https:',
    hostname: window.location.hostname,
  });

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

const isPreferences = (value: unknown): value is Record<string, boolean> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every((item) => typeof item === 'boolean');

/**
 * The trackers switched on in this device's settings of a game: the same list `useTrackerConfig`
 * gives the host, for code that needs it once and outside of it (a phone or TV without `?tracker=`).
 */
export function activeTrackerUrlsFromStorage(gameId: string): string[] {
  return filterActiveTrackers(
    buildAllTrackers({
      backendTrackerUrl: pageBackendTrackerUrl(),
      customTrackerUrls: storage.getValidated(
        `${gameId}${STORAGE_PREFIXES.WEBRTC_TRACKER_URLS}`,
        isStringList,
        [],
      ),
      trackerPreferences: storage.getValidated(
        `${gameId}${STORAGE_PREFIXES.WEBRTC_TRACKER_PREF}`,
        isPreferences,
        {},
      ),
    }),
  );
}
