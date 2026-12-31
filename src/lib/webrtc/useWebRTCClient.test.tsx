// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@thaunknown/simple-peer/lite.js', async () => ({
  default: (await import('./fakePeers')).FakePeer,
}));
vi.mock('bittorrent-tracker', async () => ({
  default: (await import('./fakePeers')).FakeTracker,
}));
vi.mock('./iceServers', () => ({
  getIceServers: () => [],
  awaitTurnRelay: () => Promise.resolve(),
}));

import { RECONNECT_DELAY_MS } from './clientCandidatePeer';
import { FakePeer, FakeTracker } from './fakePeers';
import type { WireMessage } from './trackerProtocol';
import { useWebRTCClient } from './useWebRTCClient';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const TRACKERS = ['wss://tracker.example'];

/** Lets the mounted hook find the host and connect; returns its two peers to the host. */
async function connectToHost() {
  await act(() => vi.advanceTimersByTimeAsync(1000));
  const trackerPeer = Object.assign(new FakePeer(), { id: 'tp-1', connected: true });
  act(() => {
    FakeTracker.last!.emit('peer', trackerPeer);
    trackerPeer.receive({ type: 'host_hello', partyId: 'party-1' });
  });
  const dataPeer = FakePeer.created.at(-1)!;
  expect(dataPeer).not.toBe(trackerPeer);
  act(() => dataPeer.open());
  return { dataPeer, trackerPeer };
}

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
    const { dataPeer } = await connectToHost();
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

  it('reports a search that cannot start as failed until the next one (#2454)', async () => {
    let client!: ReturnType<typeof useWebRTCClient>;
    const Phone = () => {
      client = useWebRTCClient('party-1', TRACKERS);
      return null;
    };
    const root = createRoot(document.createElement('div'));
    act(() => root.render(<Phone />));
    expect(client.status).toBe('connecting');
    const start = vi.spyOn(FakeTracker.prototype, 'start').mockImplementation(() => {
      throw new Error('no WebRTC');
    });
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(client.status).toBe('failed');

    start.mockRestore();
    await act(() => client.reconnect());
    expect(client.status).toBe('connecting');
    act(() => root.unmount());
  });

  describe('when a tracker peer is gone (#2174)', () => {
    let root: ReturnType<typeof createRoot>;
    const Phone = () => {
      useWebRTCClient('party-1', TRACKERS);
      return null;
    };
    const discover = (id: string) => {
      const trackerPeer = Object.assign(new FakePeer(), { id, connected: true });
      FakeTracker.last!.emit('peer', trackerPeer);
      return trackerPeer;
    };
    const discoverHost = (id: string) => {
      const trackerPeer = discover(id);
      trackerPeer.receive({ type: 'host_hello', partyId: 'party-1' });
      return trackerPeer;
    };

    beforeEach(async () => {
      root = createRoot(document.createElement('div'));
      act(() => root.render(<Phone />));
      await act(() => vi.advanceTimersByTimeAsync(1000));
    });
    afterEach(() => act(() => root.unmount()));

    it('does not start a candidate over it when it was waiting for its turn', () => {
      discoverHost('tp-1'); // four candidates at most; the next two wait
      const candidate = FakePeer.created.at(-1)!;
      for (const id of ['tp-2', 'tp-3', 'tp-4']) discoverHost(id);
      const [gone, waiting] = [discoverHost('tp-5'), discoverHost('tp-6')];
      gone.connected = false;
      gone.emit('close');

      act(() => candidate.emit('close'));
      FakePeer.created.at(-1)!.emit('signal', { type: 'offer', sdp: 's' });
      expect(waiting.sentMessages().at(-1)).toMatchObject({ signal: { type: 'offer' } });
    });

    it('probes the same host again when it is found through another channel', () => {
      const first = discover('host');
      expect(first.sentMessages()).toHaveLength(1);
      expect(discover('host').sent).toEqual([]); // the first one is still there
      first.emit('close');
      expect(discover('host').sentMessages()).toMatchObject([{ type: 'client_probe' }]);
    });
  });

  describe('after a lost connection (#1461)', () => {
    let client!: ReturnType<typeof useWebRTCClient>;
    const Phone = ({ autoConnect }: { autoConnect?: boolean }) => {
      client = useWebRTCClient('party-1', TRACKERS, { autoConnect });
      return null;
    };

    /** A phone whose connection to the host just dropped, and the tracker client it had used. */
    async function lostConnection(autoConnect?: boolean) {
      const root = createRoot(document.createElement('div'));
      act(() => root.render(<Phone autoConnect={autoConnect} />));
      const { dataPeer, trackerPeer } = await connectToHost();
      expect(client.isConnected).toBe(true);
      const used = FakeTracker.last;
      act(() => dataPeer.emit('close'));
      expect(client.isConnected).toBe(false);
      return { root, used, trackerPeer };
    }

    it('searches the host again when the caller left autoConnect at its default', async () => {
      const { root, used } = await lostConnection();
      await act(() => vi.advanceTimersByTimeAsync(RECONNECT_DELAY_MS));

      expect(FakeTracker.last).not.toBe(used);
      expect(FakeTracker.last!.started).toBe(true);
      act(() => root.unmount());
    });

    it('does not search again when unmounted before the delay is over', async () => {
      const { root, used } = await lostConnection(true);
      act(() => root.unmount());
      await act(() => vi.advanceTimersByTimeAsync(RECONNECT_DELAY_MS));

      expect(FakeTracker.last).toBe(used);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('does not search again when autoConnect is switched off before the delay is over', async () => {
      const { root, used } = await lostConnection(true);
      act(() => root.render(<Phone autoConnect={false} />));
      await act(() => vi.advanceTimersByTimeAsync(RECONNECT_DELAY_MS));

      expect(FakeTracker.last).toBe(used);
      act(() => root.unmount());
    });

    it('searches once, not twice, when reconnect() is called during the delay', async () => {
      const { root, used } = await lostConnection(true);
      await act(() => client.reconnect());
      const search = FakeTracker.last;
      expect(search).not.toBe(used);
      await act(() => vi.advanceTimersByTimeAsync(RECONNECT_DELAY_MS));

      expect(FakeTracker.last).toBe(search);
      expect(search!.destroyed).toBe(false);
      act(() => root.unmount());
    });

    it('keeps a connection that came back before the delay is over', async () => {
      const { root, used, trackerPeer } = await lostConnection(true);
      // The tracker channel outlives the swarm; a late `host_hello` on it starts a new candidate.
      act(() => trackerPeer.receive({ type: 'host_hello', partyId: 'party-1' }));
      const dataPeer = FakePeer.created.at(-1)!;
      act(() => dataPeer.open());
      expect(client.isConnected).toBe(true);
      await act(() => vi.advanceTimersByTimeAsync(RECONNECT_DELAY_MS));

      expect(client.isConnected).toBe(true);
      expect(dataPeer.destroyed).toBe(false);
      expect(FakeTracker.last).toBe(used);
      act(() => root.unmount());
    });

    it('ignores reconnect() of an unmounted phone', async () => {
      const { root, used } = await lostConnection(true);
      act(() => root.unmount());
      await act(() => client.reconnect());

      expect(FakeTracker.last).toBe(used);
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
