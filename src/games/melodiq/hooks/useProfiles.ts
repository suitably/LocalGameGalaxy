import { useState, useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { UserProfile } from '../types';
import { COLOR_PRESETS } from '../types';
import { generateUUID } from '../../../lib/uuid';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { readLastSingers, withoutProfile, writeLastSingers } from '../logic/lastSingers';
import { isProfileEntry, readList } from '../logic/persistedState';

interface ProfilesState {
  profiles: UserProfile[];
  /** True when the profiles were not stored yet (fresh start or legacy migration). */
  unsaved: boolean;
}

const createDefaultProfile = (t: TFunction): UserProfile => ({
  id: generateUUID(),
  name: t('melodiq.profiles.default_name', { n: 1 }),
  hue: 190,
});

/** The stored profiles; creates and stores the default one when none is left. */
export function loadOrCreateProfiles(t: TFunction): UserProfile[] {
  const stored = readList(STORAGE_KEYS.PROFILES, isProfileEntry);
  if (stored?.length) return stored;
  const created = [createDefaultProfile(t)];
  storage.setJson(STORAGE_KEYS.PROFILES, created);
  return created;
}

/** A legacy hue; a corrupt stored value must not end up as `hue: NaN` in the profile. */
const legacyHue = (key: string, fallback: number): number => {
  const hue = Number.parseInt(storage.get(key, ''), 10);
  return Number.isFinite(hue) ? hue : fallback;
};

const loadInitialData = (t: TFunction): ProfilesState => {
  const storedProfiles = readList(STORAGE_KEYS.PROFILES, isProfileEntry);

  if (storedProfiles) {
    return { profiles: storedProfiles, unsaved: false };
  }

  // Data Migration: Check for legacy P1/P2
  const p1Name = storage.get(STORAGE_KEYS.MELODIQ_P1_NAME);
  const p2Name = storage.get(STORAGE_KEYS.MELODIQ_P2_NAME);

  if (p1Name || p2Name) {
    const newProfiles: UserProfile[] = [];

    // Migrate P1
    const p1Id = generateUUID();
    const p1Hue = legacyHue(STORAGE_KEYS.MELODIQ_P1_HUE, 190);
    newProfiles.push({
      id: p1Id,
      name: p1Name || t('melodiq.profiles.default_name', { n: 1 }),
      hue: p1Hue,
    });

    // Migrate P2
    if (p2Name) {
      const p2Id = generateUUID();
      const p2Hue = legacyHue(STORAGE_KEYS.MELODIQ_P2_HUE, 120);
      newProfiles.push({
        id: p2Id,
        name: p2Name || t('melodiq.profiles.default_name', { n: 2 }),
        hue: p2Hue,
      });
    }

    return { profiles: newProfiles, unsaved: true };
  }

  // Fresh Start: Create Default Profile
  return { profiles: [createDefaultProfile(t)], unsaved: true };
};

/**
 * Stores the profiles of a first start (default profile or legacy migration) at once, so queue
 * entries and sessions can reference them before the settings were ever opened.
 */
export function useEnsureProfilesStored(): ProfilesState {
  const { t } = useTranslation();
  const [initialData] = useState(() => loadInitialData(t));
  useEffect(() => {
    if (initialData.unsaved && storage.getJson(STORAGE_KEYS.PROFILES, null) === null) {
      storage.setJson(STORAGE_KEYS.PROFILES, initialData.profiles);
    }
  }, [initialData]);
  return initialData;
}

export const useProfiles = () => {
  const { t } = useTranslation();
  const initialData = useEnsureProfilesStored();
  const [profiles, setProfiles] = useState<UserProfile[]>(initialData.profiles);
  const dataRef = useRef<ProfilesState>(initialData);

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
