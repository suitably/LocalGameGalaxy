import { describe, expect, it } from 'vitest';
import { hasPending, nextToCompare, pendingComparisons } from './hostLinkLogic';

const pending = (id: string, check: string) => ({
  id,
  name: id,
  link: { state: 'pending' as const, check },
});

describe('host link logic', () => {
  const devices = [
    { id: 'old', name: 'old' },
    { id: 'none', name: 'none', link: { state: 'none' as const } },
    { id: 'ok', name: 'ok', link: { state: 'confirmed' as const } },
    pending('a', 'AAAA'),
    pending('b', 'BBBB'),
  ];

  it('asks only about pending pairings', () => {
    expect(pendingComparisons(devices).map((c) => c.id)).toEqual(['a', 'b']);
    expect(hasPending(devices)).toBe(true);
    expect(hasPending(devices.slice(0, 3))).toBe(false);
  });

  it('shows the asked code, else the first that was not put off', () => {
    expect(nextToCompare(devices, new Set(), null)?.id).toBe('a');
    expect(nextToCompare(devices, new Set(['AAAA']), null)?.id).toBe('b');
    expect(nextToCompare(devices, new Set(['AAAA', 'BBBB']), null)).toBeNull();
    expect(nextToCompare(devices, new Set(['AAAA']), 'AAAA')?.id).toBe('a');
  });
});
