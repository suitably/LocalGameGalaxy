import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@thaunknown/simple-peer/lite.js', async () => ({
  default: (await import('./fakePeers')).FakePeer,
}));
vi.mock('bittorrent-tracker', async () => {
  const { FakeTracker } = await import('./fakePeers');
  return {
    default: class extends FakeTracker {
      constructor(opts: { announce: string[] }) {
        super(opts);
        trackers.push(this);
      }
    },
  };
});

import { FakePeer, type FakeTracker } from './fakePeers';
import { probeTrackerPeer } from './clientDiscovery';
import { movedPartyUrl } from './hostForwarding';
import type { TrackerPeer } from './trackerTypes';
import { WebRTCHostManager } from './WebRTCHostManager';

const trackers: FakeTracker[] = [];

beforeEach(() => {
  trackers.length = 0;
  vi.stubGlobal('window', { location: { protocol: 'https:', hostname: 'party.example' } });
  // The worker without a TURN relay: only STUN.
  vi.stubGlobal('fetch', async () => new Response(null, { status: 503 }));
});
afterEach(() => vi.unstubAllGlobals());

const channel = () => {
  const peer = new FakePeer();
  peer.connected = true;
  return peer;
};

describe('a host that uses another code now (#1268)', () => {
  it('sends phones of the former code to the new one and opens no connection for them', async () => {
    const onPeerCreated = vi.fn();
    const manager = new WebRTCHostManager('ROOM42', ['wss://t.example'], {
      onPeerCreated,
    } as never);
    await manager.start(['OLD123']);
    expect(trackers).toHaveLength(2);

    const phone = channel();
    trackers[1].emit('peer', phone);
    const moved = { type: 'host_hello', partyId: 'OLD123', movedTo: 'ROOM42' };
    expect(phone.sentMessages()).toEqual([moved]);
    phone.receive({ type: 'client_probe', partyId: 'OLD123' });
    phone.receive({ connectionId: 'c1', signal: { type: 'offer' } });
    expect(phone.sentMessages()).toEqual([moved, moved]);
    expect(onPeerCreated).not.toHaveBeenCalled();

    const current = channel();
    trackers[0].emit('peer', current);
    expect(current.sentMessages()).toEqual([{ type: 'host_hello', partyId: 'ROOM42' }]);

    manager.stop();
    expect(trackers.every((tracker) => tracker.destroyed)).toBe(true);
  });

  it('announces nothing when it was stopped before it started', async () => {
    const manager = new WebRTCHostManager('ROOM42', ['wss://t.example']);
    const started = manager.start(['OLD123']);
    manager.stop();
    await started;
    expect(trackers).toHaveLength(0);
  });

  it('a phone follows only the host of its own code, and only to a party code', () => {
    const peer = channel();
    const [onHostFound, onHostMoved] = [vi.fn(), vi.fn()];
    probeTrackerPeer(peer as unknown as TrackerPeer, 'tp', {
      partyId: 'OLD123',
      getIdentity: () => undefined,
      onHostFound,
      onHostMoved,
    });
    peer.receive({ type: 'host_hello', partyId: 'OTHER', movedTo: 'ROOM42' });
    peer.receive({ type: 'host_hello', partyId: 'OLD123', movedTo: 'x&role=admin' });
    peer.receive({ type: 'host_hello', partyId: 'OLD123', movedTo: 7 });
    expect(onHostMoved).not.toHaveBeenCalled();
    peer.receive({ type: 'host_hello', partyId: 'OLD123', movedTo: 'ROOM42' });
    expect(onHostMoved).toHaveBeenCalledExactlyOnceWith('ROOM42');
    expect(onHostFound).not.toHaveBeenCalled();
  });

  it('keeps the rest of the link, and leaves other pages alone', () => {
    const link =
      'https://a.example/games/melodiq?role=client&party=OLD123&tracker=wss%3A%2F%2Ft.example';
    expect(movedPartyUrl(link, 'OLD123', 'ROOM42')).toBe(link.replace('OLD123', 'ROOM42'));
    expect(movedPartyUrl('https://a.example/settings', 'OLD123', 'ROOM42')).toBeNull();
    expect(movedPartyUrl(link, 'OTHER', 'ROOM42')).toBeNull();
  });
});
