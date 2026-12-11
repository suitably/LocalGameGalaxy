import { useState, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { UserProfile, ActivePlayer } from '../types';
import { COLOR_PRESETS } from '../types';
import { generateUUID } from '../../../lib/uuid';
import { storage, STORAGE_KEYS } from '../../../lib/storage';

interface ProfilesState {
  profiles: UserProfile[];
  activePlayers: ActivePlayer[];
}

const persistProfiles = (profiles: UserProfile[], activePlayers: ActivePlayer[]) => {
  storage.setJson(STORAGE_KEYS.PROFILES, profiles);
  storage.setJson(STORAGE_KEYS.ACTIVE_SESSION, activePlayers);
};

const loadInitialData = (t: TFunction): ProfilesState => {
  const storedProfiles = storage.getJson<UserProfile[] | null>(STORAGE_KEYS.PROFILES, null);

  if (Array.isArray(storedProfiles)) {
    const storedActive = storage.getJson<ActivePlayer[]>(STORAGE_KEYS.ACTIVE_SESSION, []);
    return {
      profiles: storedProfiles,
      activePlayers: Array.isArray(storedActive) ? storedActive : [],
    };
  }

  // Data Migration: Check for legacy P1/P2
  const p1Name = storage.get(STORAGE_KEYS.MELODIQ_P1_NAME);
  const p2Name = storage.get(STORAGE_KEYS.MELODIQ_P2_NAME);

  if (p1Name || p2Name) {
    const newProfiles: UserProfile[] = [];
    const newActive: ActivePlayer[] = [];

    // Migrate P1
    const p1Id = generateUUID();
    const p1Hue = parseInt(storage.get(STORAGE_KEYS.MELODIQ_P1_HUE, '190'));
    const p1Dev = storage.get(STORAGE_KEYS.MELODIQ_P1_DEVICE);
    newProfiles.push({
      id: p1Id,
      name: p1Name || t('melodiq.profiles.default_name', { n: 1 }),
      hue: p1Hue,
    });
    newActive.push({ profileId: p1Id, deviceId: p1Dev, volume: 0.8, muted: true, latency: 0 });

    // Migrate P2
    if (p2Name) {
      const p2Id = generateUUID();
      const p2Hue = parseInt(storage.get(STORAGE_KEYS.MELODIQ_P2_HUE, '120'));
      const p2Dev = storage.get(STORAGE_KEYS.MELODIQ_P2_DEVICE);
      newProfiles.push({
        id: p2Id,
        name: p2Name || t('melodiq.profiles.default_name', { n: 2 }),
        hue: p2Hue,
      });
      newActive.push({ profileId: p2Id, deviceId: p2Dev, volume: 0.8, muted: true, latency: 0 });
    }

    return { profiles: newProfiles, activePlayers: newActive };
  }

  // Fresh Start: Create Default Profile
  const defaultId = generateUUID();
  return {
    profiles: [{ id: defaultId, name: t('melodiq.profiles.default_name', { n: 1 }), hue: 190 }],
    activePlayers: [{ profileId: defaultId, deviceId: '', volume: 0.8, muted: true, latency: 0 }],
  };
};

export const useProfiles = () => {
  const { t } = useTranslation();
  const [initialData] = useState(() => loadInitialData(t));
  const [profiles, setProfiles] = useState<UserProfile[]>(initialData.profiles);
  // Kept only so the stored session selection stays in step with the profiles
  const dataRef = useRef<ProfilesState>(initialData);

  const commit = useCallback((next: ProfilesState) => {
    dataRef.current = next;
    persistProfiles(next.profiles, next.activePlayers);
    setProfiles(next.profiles);
  }, []);

  const addProfile = useCallback(() => {
    const { profiles: prev, activePlayers } = dataRef.current;
    const newProfile: UserProfile = {
      id: generateUUID(),
      name: t('melodiq.profiles.default_name', { n: prev.length + 1 }),
      hue: COLOR_PRESETS[prev.length % COLOR_PRESETS.length].hue,
    };
    commit({ profiles: [...prev, newProfile], activePlayers });
  }, [commit, t]);

  const updateProfile = useCallback(
    (id: string, updates: Partial<UserProfile>) => {
      const { profiles: prev, activePlayers } = dataRef.current;
      commit({
        profiles: prev.map((p) => (p.id === id ? { ...p, ...updates } : p)),
        activePlayers,
      });
    },
    [commit],
  );

  const deleteProfile = useCallback(
    (id: string) => {
      const { profiles: prev, activePlayers } = dataRef.current;
      commit({
        profiles: prev.filter((p) => p.id !== id),
        activePlayers: activePlayers.filter((ap) => ap.profileId !== id),
      });
    },
    [commit],
  );

  return { profiles, addProfile, updateProfile, deleteProfile };
};
