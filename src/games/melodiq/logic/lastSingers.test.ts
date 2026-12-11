import { beforeEach, describe, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import type { ActivePlayer, MelodiqParticipant } from '../types';
import { enrichQueueParticipants } from './queueParticipantUtils';
import {
  loadStartingSingers,
  nextLastSingers,
  readLastSingers,
  startingSingers,
  withoutProfile,
  writeLastSingers,
} from './lastSingers';

const profiles = [
  { id: 'a', name: 'Anna', hue: 1 },
  { id: 'b', name: 'Ben', hue: 2 },
];
const local = (id: string): ActivePlayer => ({ profileId: id, deviceId: '' });
const phone = (id: string): ActivePlayer => ({ profileId: id, deviceId: id, isRemote: true });

describe('lastSingers', () => {
  beforeEach(() => {
    storage.remove(STORAGE_KEYS.ACTIVE_SESSION);
    storage.remove(STORAGE_KEYS.PROFILES);
  });

  it('reads null when nothing or no list was stored, and what was written otherwise', () => {
    expect(readLastSingers()).toBeNull();
    storage.set(STORAGE_KEYS.ACTIVE_SESSION, '{"profileId":"a"}');
    expect(readLastSingers()).toBeNull();
    writeLastSingers([local('a')]);
    expect(readLastSingers()).toEqual([local('a')]);
  });

  it('fresh install: the first profile sings, nobody without profiles', () => {
    expect(startingSingers(null, profiles)).toEqual([
      { profileId: 'a', deviceId: '', volume: 0.8, muted: true, latency: 0 },
    ]);
    expect(startingSingers(null, [])).toEqual([]);
  });

  it('after a song with two singers both start the next entry, in order', () => {
    const song: MelodiqParticipant[] = [
      { profileId: 'b', deviceId: '' },
      { profileId: 'a', deviceId: '' },
    ];
    writeLastSingers(nextLastSingers(song));
    expect(startingSingers(readLastSingers(), profiles).map((p) => p.profileId)).toEqual([
      'b',
      'a',
    ]);
  });

  it('a profile added later does not join; a stale old snapshot still works', () => {
    const all = [...profiles, { id: 'c', name: 'Cy', hue: 3 }];
    expect(startingSingers([local('a')], all).map((p) => p.profileId)).toEqual(['a']);
  });

  it('after a profile delete it is gone, and the first profile sings if nobody is left', () => {
    expect(withoutProfile([local('a'), local('b')], 'a')).toEqual([local('b')]);
    expect(withoutProfile([local('b')], 'a')).toBeUndefined();
    expect(withoutProfile(null, 'a')).toBeUndefined();
    expect(startingSingers([local('a')], [profiles[1]]).map((p) => p.profileId)).toEqual(['b']);
  });

  it('a renamed profile shows its new name when entries are built', () => {
    const renamed = [{ id: 'a', deviceId: '', name: 'Anni', hue: 9 }];
    const [entry] = enrichQueueParticipants(startingSingers([local('a')], renamed), renamed);
    expect(entry.name).toBe('Anni');
  });

  it('keeps the bot and phones that are connected; drops phones that left (playlist/phone request)', () => {
    const last = [local('a'), phone('p1'), phone('p2'), { profileId: 'BOT', deviceId: 'BOT' }];
    const ids = (c: ReadonlySet<string> | null) =>
      startingSingers(last, profiles, c).map((p) => p.profileId);
    expect(ids(new Set(['p2']))).toEqual(['a', 'p2', 'BOT']);
    expect(ids(null)).toEqual(['a', 'p1', 'p2', 'BOT']);
  });

  it('loadStartingSingers reads profiles and remembered list from storage', () => {
    storage.setJson(STORAGE_KEYS.PROFILES, profiles);
    expect(loadStartingSingers().map((p) => p.profileId)).toEqual(['a']);
    writeLastSingers([local('b')]);
    expect(loadStartingSingers().map((p) => p.profileId)).toEqual(['b']);
  });
});
