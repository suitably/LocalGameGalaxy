// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('simple-peer', async () => ({ default: (await import('./fakePeers')).FakePeer }));
vi.mock('bittorrent-tracker', async () => ({
  default: (await import('./fakePeers')).FakeTracker,
}));
vi.mock('./iceServers', () => ({
  getIceServers: () => [],
  awaitTurnRelay: () => Promise.resolve(),
}));

import { FakePeer, FakeTracker } from './fakePeers';
import type { WireMessage } from './trackerProtocol';
import { useWebRTCClient } from './useWebRTCClient';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const TRACKERS = ['wss://tracker.example'];

describe('useWebRTCClient', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    FakePeer.created = [];
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('logs a throwing message handler; the other listeners still get the message (#1457)', async () => {
    const failure = new Error('game bug');
    const fail = () => {
      throw failure;
    };
    let client!: ReturnType<typeof useWebRTCClient>;
    const Phone = ({ onMessage }: { onMessage: (message: WireMessage) => void }) => {
      client = useWebRTCClient('party-1', TRACKERS, { autoConnect: true, onMessage });
      return null;
    };
    const root = createRoot(document.createElement('div'));
    act(() => root.render(<Phone onMessage={fail} />));
    await act(() => vi.advanceTimersByTimeAsync(1000));

    const trackerPeer = Object.assign(new FakePeer(), { id: 'tp-1', connected: true });
    act(() => {
      FakeTracker.last!.emit('peer', trackerPeer);
      trackerPeer.receive({ type: 'host_hello', partyId: 'party-1' });
    });
    const dataPeer = FakePeer.created.at(-1)!;
    expect(dataPeer).not.toBe(trackerPeer);
    act(() => dataPeer.open());
    expect(client.isConnected).toBe(true);

    const last = vi.fn();
    client.addMessageListener(fail);
    client.addMessageListener(last);
    act(() => dataPeer.receive({ type: 'queue' }));

    expect(last).toHaveBeenCalledWith({ type: 'queue' });
    const logged = ['[WebRTCClient] Message handler failed:', 'queue', failure];
    expect(vi.mocked(console.error).mock.calls).toEqual([logged, logged]);
    act(() => root.unmount());
  });
});
