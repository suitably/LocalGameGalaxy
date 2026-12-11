import { beforeEach, describe, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { readActiveSession, writeActiveSession } from './activeSession';

describe('activeSession', () => {
  beforeEach(() => storage.remove(STORAGE_KEYS.ACTIVE_SESSION));

  it('is empty when nothing was stored', () => {
    expect(readActiveSession()).toEqual([]);
  });

  it('returns what was written', () => {
    const players = [{ profileId: 'a', deviceId: '' }];
    writeActiveSession(players);
    expect(readActiveSession()).toEqual(players);
  });

  it('falls back to empty for a stored value that is not a list', () => {
    storage.set(STORAGE_KEYS.ACTIVE_SESSION, JSON.stringify({ profileId: 'a' }));
    expect(readActiveSession()).toEqual([]);
    storage.set(STORAGE_KEYS.ACTIVE_SESSION, 'null');
    expect(readActiveSession()).toEqual([]);
  });
});
