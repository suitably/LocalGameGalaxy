import { useSyncExternalStore } from 'react';
import { storage, STORAGE_KEYS } from '../../lib/storage';

/**
 * The player's choice about YouTube videos on this device (#645), one answer for every game: Melodiq
 * backgrounds and TuneTrace songs. `unset` = never asked.
 */
export type YouTubeConsent = 'granted' | 'denied' | 'unset';

export const getYouTubeConsent = (): YouTubeConsent => {
  const value = storage.get(STORAGE_KEYS.MELODIQ_YOUTUBE_CONSENT);
  // '1' is the value stored before the denied state existed
  if (value === 'granted' || value === '1') return 'granted';
  if (value === 'denied') return 'denied';
  return 'unset';
};

const listeners = new Set<() => void>();

/** Lets the open session and the settings toggle react to each other's changes. */
const subscribeYouTubeConsent = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const setYouTubeConsent = (consent: Exclude<YouTubeConsent, 'unset'>) => {
  storage.set(STORAGE_KEYS.MELODIQ_YOUTUBE_CONSENT, consent);
  listeners.forEach((listener) => listener());
};

/** The device's YouTube consent, re-rendering on every change (dialog, settings toggle). */
export const useYouTubeConsent = (): YouTubeConsent =>
  useSyncExternalStore(subscribeYouTubeConsent, getYouTubeConsent);

/** Whether YouTube videos may be loaded on this device. */
export const hasYouTubeConsent = () => getYouTubeConsent() === 'granted';

export interface YouTubeConsentGateInput {
  localConsent: YouTubeConsent;
  hasYouTubeVideo: boolean;
  hideBackgroundVideo: boolean;
  /** A TV or phone display: it never asks and follows the host's answer. */
  isPassive: boolean;
  /** The host's answer from `GAME_STATE`; until it arrives the device's own choice applies. */
  hostConsent?: YouTubeConsent;
}

/** Whether the YouTube background may load, and whether this device has to ask first (host only). */
export const resolveYouTubeConsentGate = ({
  localConsent,
  hasYouTubeVideo,
  hideBackgroundVideo,
  isPassive,
  hostConsent,
}: YouTubeConsentGateInput) => {
  const consent = isPassive ? (hostConsent ?? localConsent) : localConsent;
  return {
    allowed: consent === 'granted',
    pending: !isPassive && hasYouTubeVideo && !hideBackgroundVideo && consent === 'unset',
  };
};
