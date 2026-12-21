import { describe, it, expect } from 'vitest';
import { sanitizeHostedPots, sanitizePotHistory } from '../persistedLists';

describe('drawpot persisted list sanitizers', () => {
  it('keeps real saved values', () => {
    const pot = { id: 'a', adminKey: 'k', title: 't', mode: 'lottery', createdAt: 1, expiresAt: 2 };
    const hist = { potId: 'a', title: 't', mode: 'lottery', draws: [], lastSeen: 1 };
    expect(sanitizeHostedPots([pot])).toEqual([pot]);
    expect(sanitizeHostedPots([])).toEqual([]);
    expect(sanitizePotHistory([hist])).toEqual([hist]);
  });
  it('returns [] for non-arrays', () => {
    for (const v of [null, {}, 'x', 3]) {
      expect(sanitizeHostedPots(v)).toEqual([]);
      expect(sanitizePotHistory(v)).toEqual([]);
    }
  });
  it('drops only invalid entries', () => {
    const pot = { id: 'a' };
    expect(sanitizeHostedPots([null, pot, [], { id: 1 }])).toEqual([pot]);
    const hist = { potId: 'a' };
    expect(sanitizePotHistory([{ id: 'a' }, hist, null])).toEqual([hist]);
  });
});
