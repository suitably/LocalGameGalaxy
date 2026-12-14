import { describe, it, expect } from 'vitest';
import { deriveSessionRole, sessionFlags, type SessionRoleInput } from './sessionRole';

const bools = [undefined, false, true];

describe('deriveSessionRole', () => {
  it('treats empty input as a host without TV', () => {
    expect(deriveSessionRole({})).toEqual({ kind: 'host', hasTv: false });
  });

  it('keeps hasTv on the host', () => {
    expect(deriveSessionRole({ hasTv: true })).toEqual({ kind: 'host', hasTv: true });
  });

  it('derives a phone client; hasTv does not matter', () => {
    expect(deriveSessionRole({ isClient: true, isPassive: true, hasTv: true })).toEqual({
      kind: 'client',
    });
  });

  it('derives the TV mirror with and without TV layout', () => {
    expect(deriveSessionRole({ isPassive: true, isTVMode: true })).toEqual({
      kind: 'mirror',
      tvLayout: true,
    });
    expect(deriveSessionRole({ isPassive: true })).toEqual({ kind: 'mirror', tvLayout: false });
    expect(deriveSessionRole({ isPassive: true, isTVMode: false })).toEqual({
      kind: 'mirror',
      tvLayout: false,
    });
  });

  it('pins the never-occurring combinations: isClient wins, then isPassive', () => {
    expect(deriveSessionRole({ isClient: true })).toEqual({ kind: 'client' });
    expect(deriveSessionRole({ isClient: true, isTVMode: true, isPassive: true })).toEqual({
      kind: 'client',
    });
    expect(deriveSessionRole({ isTVMode: true })).toEqual({ kind: 'host', hasTv: false });
  });

  it('covers the whole truth table', () => {
    for (const isClient of bools)
      for (const isPassive of bools)
        for (const isTVMode of bools)
          for (const hasTv of bools) {
            const input: SessionRoleInput = { isClient, isPassive, isTVMode, hasTv };
            const role = deriveSessionRole(input);
            if (isClient) expect(role).toEqual({ kind: 'client' });
            else if (isPassive) expect(role).toEqual({ kind: 'mirror', tvLayout: !!isTVMode });
            else expect(role).toEqual({ kind: 'host', hasTv: !!hasTv });
          }
  });
});

describe('sessionFlags', () => {
  // The five occurring prop combinations (six rows) against the old boolean expressions
  const rows: Array<[string, SessionRoleInput]> = [
    ['host', { isClient: false, isPassive: false, hasTv: false }],
    ['host with TV', { isClient: false, isPassive: false, hasTv: true }],
    ['client', { isClient: true, isPassive: true, hasTv: false }],
    ['client with hasTv', { isClient: true, isPassive: true, hasTv: true }],
    ['mirror, TV layout', { isPassive: true, isTVMode: true }],
    ['mirror, no TV layout', { isPassive: true, isTVMode: false }],
  ];
  it.each(rows)('matches the old expressions: %s', (_name, input) => {
    const { isClient = false, isPassive = false, isTVMode = false, hasTv = false } = input;
    const f = sessionFlags(deriveSessionRole(input));
    expect(f.isClient).toBe(isClient);
    expect(f.isPassive).toBe(isPassive);
    expect(f.isMirror).toBe(isTVMode || (isPassive && !isClient));
    expect(f.broadcastsResults).toBe(hasTv && !isPassive && !isClient);
    expect(f.usesVirtualClock).toBe(isPassive && isClient);
    expect(f.tvLayout).toBe(isTVMode);
  });

  it('flags a host without TV', () => {
    expect(sessionFlags({ kind: 'host', hasTv: false })).toEqual({
      isClient: false,
      isPassive: false,
      isMirror: false,
      usesVirtualClock: false,
      broadcastsResults: false,
      tvLayout: false,
      hostHasTv: false,
    });
  });

  it('flags a host with TV', () => {
    const f = sessionFlags({ kind: 'host', hasTv: true });
    expect(f.broadcastsResults).toBe(true);
    expect(f.hostHasTv).toBe(true);
    expect(f.isPassive).toBe(false);
  });

  it('flags a phone client', () => {
    expect(sessionFlags({ kind: 'client' })).toEqual({
      isClient: true,
      isPassive: true,
      isMirror: false,
      usesVirtualClock: true,
      broadcastsResults: false,
      tvLayout: false,
      hostHasTv: false,
    });
  });

  it('flags the TV mirror', () => {
    expect(sessionFlags({ kind: 'mirror', tvLayout: true })).toEqual({
      isClient: false,
      isPassive: true,
      isMirror: true,
      usesVirtualClock: false,
      broadcastsResults: false,
      tvLayout: true,
      hostHasTv: false,
    });
    expect(sessionFlags({ kind: 'mirror', tvLayout: false }).tvLayout).toBe(false);
  });
});
