import { describe, expect, it } from 'vitest';
import { listenerNotice } from './listenerNotice';

const key = (...args: Parameters<typeof listenerNotice>) => listenerNotice(...args)?.key ?? null;

describe('listenerNotice', () => {
  it('says the host is unreachable after three failures, also while trying again', () => {
    expect(key(null)).toBeNull();
    expect(key({ state: 'waiting', failures: 2, everOpen: false })).toBeNull();
    for (const state of ['waiting', 'connecting'] as const) {
      expect(key({ state, failures: 3, everOpen: false })).toBe('party.direct.listenerUnreachable');
    }
  });

  it('says a connection that was open is lost, until it is back', () => {
    expect(key({ state: 'waiting', failures: 1, everOpen: true })).toBe(
      'party.direct.guest_closed',
    );
    expect(key({ state: 'open', failures: 0, everOpen: true })).toBe('party.direct.guestConnected');
    expect(key({ state: 'closed', failures: 1, everOpen: true })).toBeNull();
  });
});
