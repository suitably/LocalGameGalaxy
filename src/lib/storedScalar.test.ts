import { beforeEach, describe, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from './storage';
import { createStoredFlag } from './storedScalar';

const KEY = STORAGE_KEYS.MELODIQ_NOTES_MIDI_SOUND;

describe('createStoredScalar', () => {
  beforeEach(() => storage.remove(KEY));

  it('reads once, writes through and can forget the cache', () => {
    const flag = createStoredFlag(KEY);
    expect(flag.get()).toBe(false);
    storage.set(KEY, '1');
    expect(flag.get()).toBe(false);
    flag.reset();
    expect(flag.get()).toBe(true);
    flag.set(false);
    expect(flag.get()).toBe(false);
    expect(storage.get(KEY)).toBe('0');
  });
});
