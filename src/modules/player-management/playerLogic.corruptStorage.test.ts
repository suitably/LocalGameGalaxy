import { describe, expect, it } from 'vitest';
import { localPlayerIdsForDevice, normalizePlayerItem } from './playerLogic';

describe('playerLogic with corrupt stored data', () => {
  it('normalizePlayerItem survives a null entry from corrupt storage', () => {
    expect(() => normalizePlayerItem(null as unknown as string)).not.toThrow();
  });

  it('normalizePlayerItem survives a non-string name', () => {
    expect(() => normalizePlayerItem({ name: 5 } as unknown as string)).not.toThrow();
  });

  it('localPlayerIdsForDevice does not throw without game players', () => {
    expect(() => localPlayerIdsForDevice([], [])).not.toThrow();
  });
});
