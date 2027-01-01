import { describe, expect, it } from 'vitest';
import { isCustomRole, isWerewolfSetupSettings } from './persistedSetup';

const bad = [null, [], 'x', 1, true];

describe('persistedSetup guards', () => {
  it('accepts realistic settings and rejects wrong shapes', () => {
    expect(isWerewolfSetupSettings({ enabledRoles: ['WITCH'], numWerewolves: 2 })).toBe(true);
    expect(isWerewolfSetupSettings({})).toBe(true);
    for (const v of bad) expect(isWerewolfSetupSettings(v)).toBe(false);
  });
  it('falls back per field', () => {
    const a = { enabledRoles: ['SEER'], numWerewolves: null };
    expect(isWerewolfSetupSettings(a)).toBe(true);
    expect(a).toEqual({ enabledRoles: ['SEER'] });
    const b = { enabledRoles: 'x', numWerewolves: 2 };
    expect(isWerewolfSetupSettings(b)).toBe(true);
    expect(b).toEqual({ numWerewolves: 2 });
  });
  it('accepts a custom role and rejects wrong shapes', () => {
    expect(isCustomRole({ id: 'r', name: 'R', abilities: [] })).toBe(true);
    const legacy = { id: 'r', name: 'R' };
    expect(isCustomRole(legacy)).toBe(true);
    expect(legacy).toEqual({ id: 'r', name: 'R' });
    for (const v of [...bad, { id: 'r', name: 'R', abilities: 'x' }])
      expect(isCustomRole(v)).toBe(false);
  });
});
