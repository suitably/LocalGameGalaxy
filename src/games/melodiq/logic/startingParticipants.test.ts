import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import type { MelodiqParticipant } from '../types';
import { setConnectedSingerIds } from './connectedSingerIds';
import { resolveStartingParticipants } from './startingParticipants';

const given: MelodiqParticipant[] = [
  { profileId: 'a', deviceId: '' },
  { profileId: 'gone', deviceId: 'gone', isRemote: true },
];

describe('resolveStartingParticipants', () => {
  beforeEach(() => {
    storage.remove(STORAGE_KEYS.ACTIVE_SESSION);
    storage.setJson(STORAGE_KEYS.PROFILES, [{ id: 'a', name: 'Anna', hue: 1 }]);
  });
  afterEach(() => {
    setConnectedSingerIds(null);
    storage.remove(STORAGE_KEYS.PROFILES);
  });

  it('drops disconnected remotes from a given list', () => {
    setConnectedSingerIds(new Set());
    expect(resolveStartingParticipants(given)).toEqual([given[0]]);
  });

  it('keeps a given list while the connected phones are unknown', () => {
    expect(resolveStartingParticipants(given)).toEqual(given);
  });

  it('falls back to the defaults and adds the requester without a list', () => {
    setConnectedSingerIds(new Set(['phone']));
    const result = resolveStartingParticipants(undefined, 'phone', 'Ben');
    expect(result.map((p) => p.profileId ?? p.deviceId)).toEqual(['a', 'phone']);
    expect(result[1]).toMatchObject({ name: 'Ben', isRemote: true });
  });
});
