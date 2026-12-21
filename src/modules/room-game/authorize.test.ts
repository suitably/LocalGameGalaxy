import { describe, expect, it } from 'vitest';
import {
  allowAll,
  combine,
  denyAll,
  hostOnly,
  isHostOrUnclaimed,
  isHostSender,
  selfOnly,
} from './authorize';

type S = { hostId?: string };
type A = { type: 'start' } | { type: 'move'; playerId: string } | { type: 'other' };

describe('room authorize helpers', () => {
  it('allowAll allows, denyAll refuses', () => {
    expect(allowAll()).toBe(true);
    expect(denyAll()).toBe(false);
  });

  it('isHostSender compares with the host id', () => {
    expect(isHostSender('h', 'h')).toBe(true);
    expect(isHostSender('h', 'x')).toBe(false);
    expect(isHostSender(undefined, 'x')).toBe(false);
  });

  it('isHostOrUnclaimed lets anyone act while no host is set', () => {
    expect(isHostOrUnclaimed('', 'x')).toBe(true);
    expect(isHostOrUnclaimed(undefined, 'x')).toBe(true);
    expect(isHostOrUnclaimed('h', 'h')).toBe(true);
    expect(isHostOrUnclaimed('h', 'x')).toBe(false);
  });

  it('combine: first deciding rule wins, unknown actions are refused', () => {
    const auth = combine<S, A>(
      hostOnly(['start']),
      selfOnly<S, A>(['move'], (a) => ('playerId' in a ? a.playerId : '')),
    );
    const s: S = { hostId: 'h' };
    expect(auth(s, { type: 'start' }, 'h')).toBe(true);
    expect(auth(s, { type: 'start' }, 'p')).toBe(false);
    expect(auth(s, { type: 'move', playerId: 'p' }, 'p')).toBe(true);
    expect(auth(s, { type: 'move', playerId: 'q' }, 'p')).toBe(false);
    expect(auth(s, { type: 'other' }, 'h')).toBe(false);
  });
});
