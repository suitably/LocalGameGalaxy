import { beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import {
  isHistoryEntry,
  isProfileEntry,
  isQueueEntry,
  isSingerEntry,
  isSongMetaEntry,
  isStoredClientProfile,
  readList,
  readNowPlaying,
  readSlotList,
  readStringList,
  readStringMap,
  storeListIfChanged,
} from './persistedState';

const notObjects = [null, [], 'x', 1, true];

describe('entry guards', () => {
  it('accept realistic saved values', () => {
    expect(isProfileEntry({ id: 'a', name: 'A', hue: 10 })).toBe(true);
    expect(isSingerEntry({ deviceId: 'd', profileId: 'a', volume: 1 })).toBe(true);
    expect(isSongMetaEntry({ id: 's', title: 'T', artist: 'A' })).toBe(true);
    expect(isHistoryEntry({ id: 's', playedAt: 1 })).toBe(true);
    expect(isQueueEntry({ id: 'q', song: { id: 's' }, participants: [] })).toBe(true);
    expect(isStoredClientProfile({ name: 'Phone', hue: 1 })).toBe(true);
  });
  it('reject null, arrays and wrong types', () => {
    for (const v of notObjects) {
      for (const guard of [isSingerEntry, isStoredClientProfile]) expect(guard(v)).toBe(false);
      for (const guard of [isProfileEntry, isSongMetaEntry, isHistoryEntry, isQueueEntry]) {
        expect(guard(v)).toBe(false);
      }
    }
    expect(isQueueEntry({ id: 'q' })).toBe(false);
    expect(isProfileEntry({ id: 3 })).toBe(false);
  });
});

describe('stored readers', () => {
  beforeEach(() => storage.remove(STORAGE_KEYS.PROFILES));

  it('readList keeps valid entries, returns null for missing or non-list values', () => {
    expect(readList(STORAGE_KEYS.PROFILES, isProfileEntry)).toBeNull();
    storage.setJson(STORAGE_KEYS.PROFILES, { id: 'a' });
    expect(readList(STORAGE_KEYS.PROFILES, isProfileEntry)).toBeNull();
    storage.setJson(STORAGE_KEYS.PROFILES, [{ id: 'a' }, null, { id: 4 }, { id: 'b' }]);
    expect(readList(STORAGE_KEYS.PROFILES, isProfileEntry)).toEqual([{ id: 'a' }, { id: 'b' }]);
  });
  it('string readers drop or blank invalid values', () => {
    storage.setJson(STORAGE_KEYS.PROFILES, ['wss://a', 3, 'wss://b']);
    expect(readStringList(STORAGE_KEYS.PROFILES)).toEqual(['wss://a', 'wss://b']);
    expect(readSlotList(STORAGE_KEYS.PROFILES)).toEqual(['wss://a', '', 'wss://b']);
    storage.setJson(STORAGE_KEYS.PROFILES, { a: 'x', b: 2 });
    expect(readStringMap(STORAGE_KEYS.PROFILES)).toEqual({ a: 'x' });
    storage.setJson(STORAGE_KEYS.PROFILES, null);
    expect(readStringList(STORAGE_KEYS.PROFILES)).toEqual([]);
    expect(readSlotList(STORAGE_KEYS.PROFILES)).toEqual([]);
    expect(readStringMap(STORAGE_KEYS.PROFILES)).toEqual({});
  });
  it('readNowPlaying rejects wrong shapes', () => {
    storage.setJson(STORAGE_KEYS.PROFILES, { id: 's', title: 'T' });
    expect(readNowPlaying(STORAGE_KEYS.PROFILES)).toEqual({ id: 's', title: 'T' });
    storage.setJson(STORAGE_KEYS.PROFILES, [1]);
    expect(readNowPlaying(STORAGE_KEYS.PROFILES)).toBeNull();
  });
});

describe('storeListIfChanged (#1448)', () => {
  it('writes only a list that differs from the stored one', () => {
    const set = vi.spyOn(storage, 'set');
    storeListIfChanged('k', [{ id: '1' }]);
    storeListIfChanged('k', [{ id: '1' }]);
    expect(set).toHaveBeenCalledTimes(1);
    storeListIfChanged('k', [{ id: '2' }]);
    expect(set).toHaveBeenCalledTimes(2);
    set.mockRestore();
    storage.remove('k');
  });
});
