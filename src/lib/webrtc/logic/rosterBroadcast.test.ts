import { describe, expect, it, vi } from 'vitest';
import type { RemotePeerBase } from '../WebRTCHostManager';
import { buildRoster, startRosterBroadcast, type RosterRoleSource } from './rosterBroadcast';

type Peer = RemotePeerBase & { peerId: string };

const peers = [
  { peerId: 'p1', name: 'A', deviceId: 'd1', connectionId: 'c1', hue: 3 },
  { peerId: 'p2', name: 'B' },
] as Peer[];

const fakeSource = (roles: Record<string, string>) => {
  const listeners = new Set<() => void>();
  const source: RosterRoleSource = {
    getRole: (id) => roles[id],
    subscribe: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
  return { source, roles, notify: () => listeners.forEach((l) => l()), listeners };
};

describe('buildRoster', () => {
  it('maps peers and falls back to guest', () => {
    expect(buildRoster(peers, (p) => (p.deviceId === 'd1' ? 'admin' : undefined))).toEqual([
      { id: 'p1', connectionId: 'c1', name: 'A', hue: 3, deviceId: 'd1', role: 'admin' },
      {
        id: 'p2',
        connectionId: undefined,
        name: 'B',
        hue: undefined,
        deviceId: undefined,
        role: 'guest',
      },
    ]);
  });
});

describe('startRosterBroadcast', () => {
  it('broadcasts roles from the source, by device id or else peer id', () => {
    const { source } = fakeSource({ d1: 'admin', p2: 'queue_manager' });
    const manager = { broadcast: vi.fn() };
    startRosterBroadcast(manager, peers, source);
    const sent = manager.broadcast.mock.calls[0][0] as { type: string; roster: { role: string }[] };
    expect(sent.type).toBe('roster.update');
    expect(sent.roster.map((r) => r.role)).toEqual(['admin', 'queue_manager']);
  });

  it('re-broadcasts the current roles when the source notifies', () => {
    const fake = fakeSource({ d1: 'guest' });
    const manager = { broadcast: vi.fn() };
    startRosterBroadcast(manager, peers, fake.source);
    fake.roles.d1 = 'admin';
    fake.notify();
    expect(manager.broadcast).toHaveBeenCalledTimes(2);
    const sent = manager.broadcast.mock.calls[1][0] as { roster: { role: string }[] };
    expect(sent.roster[0].role).toBe('admin');
  });

  it('stops listening after cleanup', () => {
    const fake = fakeSource({});
    const manager = { broadcast: vi.fn() };
    const stop = startRosterBroadcast(manager, peers, fake.source);
    stop();
    expect(fake.listeners.size).toBe(0);
    fake.notify();
    expect(manager.broadcast).toHaveBeenCalledTimes(1);
  });

  it('broadcasts guests once when there is no source', () => {
    const manager = { broadcast: vi.fn() };
    const stop = startRosterBroadcast(manager, peers);
    expect(manager.broadcast).toHaveBeenCalledTimes(1);
    const sent = manager.broadcast.mock.calls[0][0] as { roster: { role: string }[] };
    expect(sent.roster.map((r) => r.role)).toEqual(['guest', 'guest']);
    expect(() => stop()).not.toThrow();
  });
});
