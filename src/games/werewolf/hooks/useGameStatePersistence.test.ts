import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react', () => ({ useCallback: <T>(fn: T) => fn }));

import { useGameStatePersistence } from './useGameStatePersistence';
import { storage, STORAGE_KEYS } from '../../../lib/storage';

describe('useGameStatePersistence', () => {
  beforeEach(() => storage.remove(STORAGE_KEYS.WEREWOLF_STATE));

  it('restores a save without savedAt and hasSavedGame agrees', () => {
    storage.setJson(STORAGE_KEYS.WEREWOLF_STATE, {
      state: { phase: 'NIGHT', round: 2, players: [] },
    });
    const p = useGameStatePersistence();
    expect(p.hasSavedGame()).toBe(true);
    expect(p.loadGameState()).not.toBeNull();
  });

  it('garbage is no saved game', () => {
    storage.set(STORAGE_KEYS.WEREWOLF_STATE, 'not json');
    const p = useGameStatePersistence();
    expect(p.hasSavedGame()).toBe(false);
    expect(p.loadGameState()).toBeNull();
    storage.setJson(STORAGE_KEYS.WEREWOLF_STATE, { state: { players: 'x' } });
    expect(p.hasSavedGame()).toBe(false);
  });
});
