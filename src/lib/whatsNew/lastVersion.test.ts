import { beforeEach, describe, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '../storage';
import { FIRST_KEPT_VERSION, rememberFirstVersion, takeUpdate, whatsNewSince } from './lastVersion';
import { compareVersions, releaseVersion, type Release, type ReleaseItemType } from './releases';

const release = (version: string, type: ReleaseItemType): Release => ({
  version,
  date: '2026-01-01',
  items: [{ type, en: 'x', de: 'x' }],
});
const LIST = [
  release('1.8.0', 'added'),
  release('1.7.1', 'fixed'),
  release('1.7.0', 'changed'),
  release('1.6.0', 'added'),
];
/** A build only knows the releases up to its own. */
const listOf = async (version: string) =>
  LIST.filter((r) => compareVersions(r.version, releaseVersion(version)!) <= 0);
/** Opens the app in `version` and then the hub. */
const visitHub = (version: string) => {
  rememberFirstVersion(version);
  return takeUpdate(undefined, version, () => listOf(version));
};

beforeEach(() => storage.clear());

describe('the notice after an update', () => {
  it('does not come on a first install, also not after its first language is stored', async () => {
    expect(await visitHub('1.6.0')).toBeNull();
    storage.set(STORAGE_KEYS.LANGUAGE, 'en');
    expect(await visitHub('1.6.0')).toBeNull();
    expect(whatsNewSince()).toBeNull();
  });

  it('comes once after an update, also over several releases', async () => {
    await visitHub('1.6.0');
    expect(await visitHub('1.8.0 (ab12cd34)')).toBe('1.8.0');
    expect(whatsNewSince()).toBe('1.6.0');
    expect(await visitHub('1.8.0')).toBeNull();
    expect(whatsNewSince()).toBe('1.6.0');
  });

  it('stays away for fixes, which join the last news in the sheet', async () => {
    await visitHub('1.6.0');
    expect(await visitHub('1.7.0')).toBe('1.7.0');
    expect(await visitHub('1.7.1')).toBeNull();
    expect(whatsNewSince()).toBe('1.6.0');
  });

  it('reaches a device that was used before the app kept its version', async () => {
    storage.set(STORAGE_KEYS.LANGUAGE, 'de');
    expect(await visitHub('1.6.0')).toBe('1.6.0');
    expect(whatsNewSince()).toBe(FIRST_KEPT_VERSION);
  });

  it('waits for the hub: a guest in a room only starts the app', async () => {
    await visitHub('1.6.0');
    rememberFirstVersion('1.7.0');
    rememberFirstVersion('1.8.0');
    expect(await visitHub('1.8.0')).toBe('1.8.0');
    expect(whatsNewSince()).toBe('1.6.0');
  });

  it('is kept for the next visit when the hub is left while the list loads', async () => {
    await visitHub('1.6.0');
    expect(
      await takeUpdate(
        () => false,
        '1.7.0',
        () => listOf('1.7.0'),
      ),
    ).toBeNull();
    const fails = () => Promise.reject(new Error('offline'));
    await expect(takeUpdate(undefined, '1.7.0', fails)).rejects.toThrow('offline');
    expect(await visitHub('1.7.0')).toBe('1.7.0');
  });

  it('is shown by one of two hubs at a time', async () => {
    await visitHub('1.6.0');
    expect(await Promise.all([visitHub('1.7.0'), visitHub('1.7.0')])).toEqual(['1.7.0', null]);
  });

  it('starts over after a downgrade and after a damaged record', async () => {
    await visitHub('1.8.0');
    expect(await visitHub('1.6.0')).toBeNull();
    storage.set(STORAGE_KEYS.APP_LAST_VERSION, '{"version":7}');
    expect(await visitHub('1.6.0')).toBeNull();
    expect(await visitHub('1.7.0')).toBe('1.7.0');
  });
});
