import { describe, expect, it } from 'vitest';
import { guestAccept, hostApply, nextHostEpoch, revisionOrder } from './roomSync';

const add = (s: number, a: number) => s + a;

describe('room game sync', () => {
  it('the host applies allowed actions and counts revisions', () => {
    const next = hostApply({ state: 1, rev: 3 }, 2, 'p', add);
    expect(next).toEqual({ state: 3, rev: 4 });
    expect(hostApply({ state: 1, rev: 3 }, 2, 'p', add, () => false)).toBeNull();
    expect(hostApply({ state: 1, rev: 3 }, 0, 'p', (s) => s)).toBeNull();
  });

  it('a guest keeps the newer state', () => {
    expect(guestAccept(4, 5)).toBe(true);
    expect(guestAccept(5, 5)).toBe(false);
    expect(guestAccept(6, 5)).toBe(false);
  });

  it('orders host runs by epoch, keeps rev order within one run and for old clients', () => {
    const none = new Set<number>();
    expect(revisionOrder({ rev: 5, epoch: 1 }, { rev: 5, epoch: 1 }, none)).toBe(0);
    expect(revisionOrder({ rev: 5, epoch: 1 }, { rev: 4, epoch: 1 }, none)).toBe(-1);
    expect(revisionOrder({ rev: 5, epoch: 1 }, { rev: 0, epoch: 2 }, none)).toBe(1);
    expect(revisionOrder({ rev: 5, epoch: 2 }, { rev: 9, epoch: 1 }, new Set([1]))).toBe(-1);
    // A takeover host whose clock is behind still wins with the rev it continued from.
    expect(revisionOrder({ rev: 5, epoch: 2 }, { rev: 6, epoch: 1 }, none)).toBe(1);
    expect(revisionOrder({ rev: 5 }, { rev: 4, epoch: 3 }, none)).toBe(-1);
    expect(revisionOrder({ rev: 5, epoch: 3 }, { rev: 6 }, none)).toBe(1);
  });

  it('host epochs rise even when two runs start in the same millisecond', () => {
    const a = nextHostEpoch(1000);
    expect(nextHostEpoch(1000)).toBeGreaterThan(a);
  });
});
