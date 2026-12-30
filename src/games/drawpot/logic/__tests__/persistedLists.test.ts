import { describe, it, expect } from 'vitest';
import { sanitizeHostedPots, sanitizeParticipantIds, sanitizePotHistory } from '../persistedLists';

describe('drawpot persisted list sanitizers', () => {
  it('keeps real saved values', () => {
    const pot = { id: 'a', adminKey: 'k', title: 't', mode: 'lottery', createdAt: 1, expiresAt: 2 };
    const hist = { potId: 'a', title: 't', mode: 'lottery', draws: [], lastSeen: 1 };
    expect(sanitizeHostedPots([pot])).toEqual([pot]);
    expect(sanitizeHostedPots([])).toEqual([]);
    expect(sanitizePotHistory([hist])).toEqual([hist]);
  });
  it('keeps the draws every earlier version stored', () => {
    const draw = { entryId: '0', label: 'A', participantId: 'p', at: 1 };
    const first = { potId: 'a', title: 't', mode: 'pot', draws: [draw], lastSeen: 1 };
    const santa = {
      ...first,
      server: 'https://x',
      identityLabel: 'Anna',
      draws: [{ ...draw, identityId: '1', requestId: 'r' }],
    };
    expect(sanitizePotHistory([first, santa])).toEqual([first, santa]);
  });
  it('returns [] for non-arrays', () => {
    for (const v of [null, {}, 'x', 3]) {
      expect(sanitizeHostedPots(v)).toEqual([]);
      expect(sanitizePotHistory(v)).toEqual([]);
      expect(sanitizeParticipantIds(v)).toEqual([]);
    }
  });
  it('drops only invalid entries', () => {
    const pot = { id: 'a', adminKey: 'k', title: '', createdAt: 1, expiresAt: 2 };
    expect(sanitizeHostedPots([null, pot, [], { ...pot, id: 1 }])).toEqual([pot]);
    const hist = { potId: 'a', title: '', draws: [{ label: 'A', at: 1 }] };
    const badName = { ...hist, identityLabel: {} };
    expect(sanitizePotHistory([{ id: 'a' }, hist, badName, null])).toEqual([hist]);
    const own = { potId: 'a', server: 'https://x', id: 'p' };
    expect(sanitizeParticipantIds([hist, own, { potId: 'a', id: '' }, null])).toEqual([own]);
  });
});
