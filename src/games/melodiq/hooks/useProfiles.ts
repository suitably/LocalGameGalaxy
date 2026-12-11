import { useState, useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { UserProfile } from '../types';
import { COLOR_PRESETS } from '../types';
import { generateUUID } from '../../../lib/uuid';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { readLastSingers, withoutProfile, writeLastSingers } from '../logic/lastSingers';

interface ProfilesState {
  profiles: UserProfile[];
  /** True when the profiles were not stored yet (fresh start or legacy migration). */
  unsaved: boolean;
}

const loadInitialData = (t: TFunction): ProfilesState => {
  const storedProfiles = storage.getJson<UserProfile[] | null>(STORAGE_KEYS.PROFILES, null);

  if (Array.isArray(storedProfiles)) {
    return { profiles: storedProfiles, unsaved: false };
  }

  // Data Migration: Check for legacy P1/P2
  const p1Name = storage.get(STORAGE_KEYS.MELODIQ_P1_NAME);
  const p2Name = storage.get(STORAGE_KEYS.MELODIQ_P2_NAME);

  if (p1Name || p2Name) {
    const newProfiles: UserProfile[] = [];

    // Migrate P1
    const p1Id = generateUUID();
    const p1Hue = parseInt(storage.get(STORAGE_KEYS.MELODIQ_P1_HUE, '190'));
    newProfiles.push({
      id: p1Id,
      name: p1Name || t('melodiq.profiles.default_name', { n: 1 }),
      hue: p1Hue,
    });

    // Migrate P2
    if (p2Name) {
      const p2Id = generateUUID();
      const p2Hue = parseInt(storage.get(STORAGE_KEYS.MELODIQ_P2_HUE, '120'));
      newProfiles.push({
        id: p2Id,
        name: p2Name || t('melodiq.profiles.default_name', { n: 2 }),
        hue: p2Hue,
      });
    }

    return { profiles: newProfiles, unsaved: true };
  }

  // Fresh Start: Create Default Profile
  const defaultId = generateUUID();
  return {
    profiles: [{ id: defaultId, name: t('melodiq.profiles.default_name', { n: 1 }), hue: 190 }],
    unsaved: true,
  };
};

export const useProfiles = () => {
  const { t } = useTranslation();
  const [initialData] = useState(() => loadInitialData(t));
  const [profiles, setProfiles] = useState<UserProfile[]>(initialData.profiles);
  const dataRef = useRef<ProfilesState>(initialData);

  // Profiles created at the first start are stored at once, so queue entries can reference them
  useEffect(() => {
    if (initialData.unsaved) storage.setJson(STORAGE_KEYS.PROFILES, initialData.profiles);
  }, [initialData]);

  const commit = useCallback((next: ProfilesState) => {
    dataRef.current = next;
    storage.setJson(STORAGE_KEYS.PROFILES, next.profiles);
    setProfiles(next.profiles);
  }, []);

  const addProfile = useCallback(() => {
    const { profiles: prev } = dataRef.current;
    const newProfile: UserProfile = {
      id: generateUUID(),
      name: t('melodiq.profiles.default_name', { n: prev.length + 1 }),
      hue: COLOR_PRESETS[prev.length % COLOR_PRESETS.length].hue,
    };
    commit({ profiles: [...prev, newProfile], unsaved: false });
  }, [commit, t]);

  const updateProfile = useCallback(
    (id: string, updates: Partial<UserProfile>) => {
      const { profiles: prev } = dataRef.current;
      commit({
        profiles: prev.map((p) => (p.id === id ? { ...p, ...updates } : p)),
        unsaved: false,
      });
    },
    [commit],
  );

  const deleteProfile = useCallback(
    (id: string) => {
      const { profiles: prev } = dataRef.current;
      commit({ profiles: prev.filter((p) => p.id !== id), unsaved: false });
      const pruned = withoutProfile(readLastSingers(), id);
      if (pruned) writeLastSingers(pruned);
    },
    [commit],
  );

  return { profiles, addProfile, updateProfile, deleteProfile };
};
