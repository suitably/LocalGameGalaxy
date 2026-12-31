import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@thaunknown/simple-peer/lite.js', async () => ({
  default: (await import('./fakePeers')).FakePeer,
}));
vi.mock('./iceServers', () => ({ getIceServers: vi.fn(() => []) }));

import { FakePeer } from './fakePeers';
import { getIceServers } from './iceServers';
import {
  connectionIds,
  sendIdentity,
  startCandidatePeer,
  type CandidateHost,
} from './clientCandidatePeer';
import { PEER_TIMEOUT_MS } from './heartbeat';
import type { TrackerPeer } from './trackerTypes';

function makeHost(overrides: Partial<CandidateHost> = {}) {
  let active: unknown = null;
  let connected = false;
  const host: CandidateHost = {
    isConnected: () => connected,
    activePeer: () => active as never,
    candidates: new Set(),
    onAppMessage: vi.fn(),
    onWon: vi.fn((peer) => {
      connected = true;
      active = peer;
    }),
    onLost: vi.fn(() => {
      connected = false;
    }),
    onEnded: vi.fn(),
    ...overrides,
  };
  return host;
}

describe('startCandidatePeer', () => {
  let tracker: FakePeer;

  const start = (host: CandidateHost) => {
    tracker = new FakePeer();
    tracker.connected = true;
    startCandidatePeer(tracker as unknown as TrackerPeer, 'tp', host);
    return FakePeer.created.at(-1)!;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    FakePeer.created = [];
    vi.stubGlobal('window', { location: { protocol: 'https:', hostname: 'party.example' } });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('relays its signals wrapped with its connection id', () => {
    const host = makeHost();
    const peer = start(host);
    const trackerBefore = tracker.sent.length;
    peer.emit('signal', { type: 'offer', sdp: 's' });
    const sent = tracker.sentMessages().slice(trackerBefore);
    expect(sent).toEqual([
      { connectionId: connectionIds.get(peer as never), signal: { type: 'offer', sdp: 's' } },
    ]);
    expect(host.candidates.has(peer as never)).toBe(true);
  });

  it('feeds signals of its own connection to the peer and ignores foreign ones', () => {
    const peer = start(makeHost());
    const id = connectionIds.get(peer as never);
    tracker.receive({ connectionId: id, signal: { type: 'answer' } });
    tracker.receive({ connectionId: 'other', signal: { type: 'answer' } });
    expect(peer.signalled).toEqual([{ type: 'answer' }]);
  });

  it('wins when it connects first and tells the host', () => {
    const host = makeHost();
    const peer = start(host);
    peer.open();
    expect(host.onWon).toHaveBeenCalledWith(peer, tracker);
  });

  it('destroys itself when another candidate already won', () => {
    const host = makeHost({ isConnected: () => true });
    const peer = start(host);
    peer.open();
    expect(peer.destroyed).toBe(true);
    expect(host.onWon).not.toHaveBeenCalled();
  });

  it('answers pings and forwards application messages of the active peer only', () => {
    const host = makeHost();
    const peer = start(host);
    peer.open();
    peer.receive({ type: 'ping', t: 42 });
    peer.receive({ type: 'game_state_update' });
    expect(peer.sentMessages().at(-1)).toEqual({ type: 'pong', t: 42 });
    expect(host.onAppMessage).toHaveBeenCalledWith({ type: 'game_state_update' });

    const idleHost = makeHost();
    const idle = start(idleHost);
    idle.receive({ type: 'game_state_update' });
    expect(idleHost.onAppMessage).not.toHaveBeenCalled();
  });

  it('logs a failing message handler and goes on with the chunk (#1457)', () => {
    const failure = new Error('game bug');
    const onAppMessage = vi.fn().mockImplementationOnce(() => {
      throw failure;
    });
    const peer = start(makeHost({ onAppMessage }));
    peer.open();
    peer.emit('data', '{"type":"first"}\nno json\n{"type":"next"}\n');
    expect(onAppMessage).toHaveBeenLastCalledWith({ type: 'next' });
    expect(vi.mocked(console.error).mock.calls).toEqual([
      ['[WebRTCClient] Message handler failed:', 'first', failure],
    ]);
  });

  it('times out a candidate that never connects, and goes on with the next tracker peer', () => {
    const host = makeHost();
    const peer = start(host);
    vi.advanceTimersByTime(10_000);
    expect(peer.destroyed).toBe(true);
    peer.emit('close');
    expect(host.onEnded).toHaveBeenCalledWith('tp');
    expect(host.candidates.size).toBe(0);
  });

  it('reports a lost connection with the last error and does not search on by itself', () => {
    const host = makeHost();
    const peer = start(host);
    peer.open();
    const error = new Error('ice failed');
    peer.emit('error', error);
    peer.emit('close');
    expect(host.onLost).toHaveBeenCalledWith(error);
    expect(host.onEnded).toHaveBeenCalledWith('tp');
  });

  it('drops a host that stopped pinging', () => {
    const host = makeHost();
    const peer = start(host);
    peer.open();
    vi.advanceTimersByTime(PEER_TIMEOUT_MS + 1000);
    expect(peer.destroyed).toBe(true);
  });

  it('gives up a pending candidate when the tracker channel closes first', () => {
    const host = makeHost();
    const peer = start(host);
    tracker.emit('close');
    expect(peer.destroyed).toBe(true);
    peer.emit('close');
    expect(host.onEnded).toHaveBeenCalledTimes(1);
    expect(host.onEnded).toHaveBeenCalledWith('tp');
  });

  it('is done with the tracker channel once it ended itself', () => {
    const host = makeHost();
    start(host).emit('close');
    tracker.emit('close');
    expect(host.onEnded).toHaveBeenCalledTimes(1);
  });

  it('starts once the tracker channel connects', () => {
    const host = makeHost();
    tracker = new FakePeer();
    startCandidatePeer(tracker as unknown as TrackerPeer, 'tp', host);
    expect(FakePeer.created).toEqual([tracker]);
    tracker.open();
    expect(FakePeer.created).toHaveLength(2);
  });

  it('reports a failing peer constructor as ended', () => {
    vi.mocked(getIceServers).mockImplementationOnce(() => {
      throw new Error('no ice servers');
    });
    const host = makeHost();
    start(host);
    expect(host.onEnded).toHaveBeenCalledWith('tp');
  });
});

describe('sendIdentity', () => {
  it('sends identify on the data and tracker channels, naming the connection', () => {
    const peer = new FakePeer();
    peer.connected = true;
    const tracker = new FakePeer();
    tracker.connected = true;
    connectionIds.set(peer as never, 'c1');
    sendIdentity(peer as never, { name: 'Ann', hue: 3, deviceId: 'd' }, tracker as never);
    const expected = { type: 'identify', name: 'Ann', hue: 3, deviceId: 'd', connectionId: 'c1' };
    expect(peer.sentMessages()).toEqual([expected]);
    expect(tracker.sentMessages()).toEqual([expected]);
  });

  it('does nothing without identity or for a peer it did not start', () => {
    const peer = new FakePeer();
    peer.connected = true;
    sendIdentity(peer as never, { name: 'Ann', hue: 3 });
    connectionIds.set(peer as never, 'c1');
    sendIdentity(peer as never, undefined);
    expect(peer.sent).toEqual([]);
  });
});
