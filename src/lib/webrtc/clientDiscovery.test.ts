import { describe, it, expect, vi } from 'vitest';
import { FakePeer } from './fakePeers';
import { probeTrackerPeer } from './clientDiscovery';
import type { TrackerPeer } from './trackerTypes';

const asTracker = (peer: FakePeer) => peer as unknown as TrackerPeer;

describe('probeTrackerPeer', () => {
  const identity = { name: 'Ann', hue: 10, deviceId: 'd1' };

  it('sends a client_probe at once on a connected channel', () => {
    const peer = new FakePeer();
    peer.connected = true;
    probeTrackerPeer(asTracker(peer), 'tp', {
      partyId: 'p',
      getIdentity: () => identity,
      onHostFound: vi.fn(),
    });
    expect(peer.sentMessages()).toEqual([
      { type: 'client_probe', partyId: 'p', deviceId: 'd1', name: 'Ann' },
    ]);
  });

  it('waits for the channel to connect before probing', () => {
    const peer = new FakePeer();
    probeTrackerPeer(asTracker(peer), 'tp', {
      partyId: 'p',
      getIdentity: () => undefined,
      onHostFound: vi.fn(),
    });
    expect(peer.sent).toEqual([]);
    peer.open();
    expect(peer.sentMessages()).toEqual([{ type: 'client_probe', partyId: 'p' }]);
  });

  it('reports host_hello of its own party only, and stops listening when the channel closes', () => {
    const peer = new FakePeer();
    peer.connected = true;
    const onHostFound = vi.fn();
    probeTrackerPeer(asTracker(peer), 'tp', {
      partyId: 'p',
      getIdentity: () => undefined,
      onHostFound,
    });

    peer.receive({ type: 'host_hello', partyId: 'other' });
    peer.receive({ type: 'something' });
    expect(onHostFound).not.toHaveBeenCalled();

    peer.receive({ type: 'host_hello', partyId: 'p' });
    expect(onHostFound).toHaveBeenCalledTimes(1);

    peer.emit('close');
    peer.receive({ type: 'host_hello', partyId: 'p' });
    expect(onHostFound).toHaveBeenCalledTimes(1);
  });

  it('logs a failing callback and goes on with the chunk (#1457)', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const peer = new FakePeer();
    peer.connected = true;
    const failure = new Error('no peer');
    const onHostFound = vi.fn().mockImplementationOnce(() => {
      throw failure;
    });
    probeTrackerPeer(asTracker(peer), 'tp', {
      partyId: 'p',
      getIdentity: () => undefined,
      onHostFound,
    });
    const hello = '{"type":"host_hello","partyId":"p"}\n';
    peer.emit('data', hello + hello);
    expect(onHostFound).toHaveBeenCalledTimes(2);
    expect(error.mock.calls).toEqual([
      ['[WebRTCClient] Message handler failed:', 'host_hello', failure],
    ]);
    error.mockRestore();
  });

  it('survives a send error and malformed data', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const peer = new FakePeer();
    peer.connected = true;
    peer.send = () => {
      throw new Error('closed');
    };
    const onHostFound = vi.fn();
    probeTrackerPeer(asTracker(peer), 'tp', {
      partyId: 'p',
      getIdentity: () => undefined,
      onHostFound,
    });
    peer.emit('data', '{broken\n{"type":"host_hello","partyId":"p"}\n');
    expect(onHostFound).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });
});
