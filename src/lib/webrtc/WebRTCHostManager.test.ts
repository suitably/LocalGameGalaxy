import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@thaunknown/simple-peer/lite.js', async () => ({
  default: (await import('./fakePeers')).FakePeer,
}));
vi.mock('bittorrent-tracker', async () => ({
  default: (await import('./fakePeers')).FakeTracker,
}));

import { WebRTCHostManager, type RemotePeerBase } from './WebRTCHostManager';
import type { WireMessage } from './trackerProtocol';
import { storage, STORAGE_KEYS } from '../storage';
import { PEER_TIMEOUT_MS } from './heartbeat';
import { FakePeer, FakeTracker } from './fakePeers';

/** A phone's tracker channel: connected, with the host's side of it being `trackerPeer`. */
function openTrackerChannel(id = 'tp-1') {
  const trackerPeer = new FakePeer() as InstanceType<typeof FakePeer> & { id: string };
  trackerPeer.id = id;
  trackerPeer.connected = true;
  FakeTracker.last!.emit('peer', trackerPeer);
  return trackerPeer;
}

const offer = (connectionId: string) => ({ connectionId, signal: { type: 'offer', sdp: 'sdp' } });

/** Negotiates a data peer over the channel and returns it, connected. */
function connectPhone(trackerPeer: InstanceType<typeof FakePeer>, connectionId = 'c1') {
  const before = FakePeer.created.length;
  trackerPeer.receive(offer(connectionId));
  const dataPeer = FakePeer.created[before];
  dataPeer.open();
  return dataPeer;
}

describe('WebRTCHostManager', () => {
  let manager: WebRTCHostManager;
  const callbacks = {
    onPeerCreated: vi.fn(),
    onPeerConnected: vi.fn(),
    onPeerUpdated: vi.fn(),
    onPeerRemoved: vi.fn(),
    onPeerDisconnected: vi.fn(),
    onMessage: vi.fn(),
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    vi.stubGlobal('window', { location: { protocol: 'https:', hostname: 'party.example' } });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    FakePeer.created = [];
    Object.values(callbacks).forEach((fn) => fn.mockClear());
    manager = new WebRTCHostManager('party-1', ['wss://tracker.example'], callbacks);
    await manager.start();
  });

  afterEach(() => {
    manager.stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('gives phones that join later the relay credentials of that moment (#1778)', () => {
    const { rtcConfig } = FakeTracker.last!.opts;
    const usernames = () => rtcConfig!.iceServers!.map((s) => s.username);
    expect(usernames()).not.toContain('later');
    storage.setJson(STORAGE_KEYS.WEBRTC_TURN_SERVER, {
      url: 'turn:own.example:3478',
      username: 'later',
      credential: 'pw',
    });
    expect(usernames()).toContain('later');
    storage.remove(STORAGE_KEYS.WEBRTC_TURN_SERVER);
  });

  it('announces on the tracker with the party info hash', () => {
    const tracker = FakeTracker.last!;
    expect(tracker.started).toBe(true);
    expect(tracker.opts.announce).toEqual(['wss://tracker.example']);
  });

  it('greets a tracker peer with host_hello, again after client_probe', () => {
    const trackerPeer = openTrackerChannel();
    expect(trackerPeer.sentMessages()).toEqual([{ type: 'host_hello', partyId: 'party-1' }]);
    trackerPeer.receive({ type: 'client_probe', partyId: 'party-1' });
    expect(trackerPeer.sentMessages()).toHaveLength(2);
  });

  it('answers an offer with a data peer and relays its signals over the tracker channel', () => {
    const trackerPeer = openTrackerChannel();
    trackerPeer.receive(offer('c1'));
    const [dataPeer] = FakePeer.created.slice(-1);
    expect(callbacks.onPeerCreated).toHaveBeenCalledTimes(1);
    expect(dataPeer.signalled).toEqual([{ type: 'offer', sdp: 'sdp' }]);

    dataPeer.emit('signal', { type: 'answer', sdp: 'a' });
    expect(trackerPeer.sentMessages().at(-1)).toEqual({
      connectionId: 'c1',
      signal: { type: 'answer', sdp: 'a' },
    });
  });

  it('forwards ICE candidates of the current connection but not answers', () => {
    const trackerPeer = openTrackerChannel();
    trackerPeer.receive(offer('c1'));
    const dataPeer = FakePeer.created.at(-1)!;
    trackerPeer.receive({ connectionId: 'c1', signal: { candidate: { candidate: 'x' } } });
    trackerPeer.receive({ connectionId: 'c1', signal: { type: 'answer' } });
    trackerPeer.receive({ connectionId: 'other', signal: { candidate: { candidate: 'y' } } });
    expect(dataPeer.signalled).toHaveLength(2);
  });

  it('replaces the data peer when a new offer arrives on the same channel', () => {
    const trackerPeer = openTrackerChannel();
    trackerPeer.receive(offer('c1'));
    const first = FakePeer.created.at(-1)!;
    trackerPeer.receive(offer('c2'));
    expect(first.destroyed).toBe(true);
    expect(FakePeer.created.at(-1)).not.toBe(first);
  });

  it('applies identify from the data channel and reports the update', () => {
    const dataPeer = connectPhone(openTrackerChannel());
    expect(callbacks.onPeerConnected).toHaveBeenCalledWith(
      expect.any(String),
      'Phone 1',
      undefined,
      'c1',
      undefined,
    );
    dataPeer.receive({ type: 'identify', name: 'Ann', hue: 120, deviceId: 'd1' });
    expect(callbacks.onPeerUpdated).toHaveBeenCalledWith(
      expect.any(String),
      'Ann',
      120,
      'c1',
      'd1',
    );
  });

  it.each(['data channel', 'tracker channel'])(
    'keeps malformed identify fields from the %s out of the peer',
    (channel) => {
      const trackerPeer = openTrackerChannel();
      const dataPeer = connectPhone(trackerPeer);
      const from = channel === 'data channel' ? dataPeer : trackerPeer;
      from.receive({
        type: 'identify',
        connectionId: 'c1',
        name: { a: 1 },
        hue: 'x',
        deviceId: [1],
      });
      expect(callbacks.onPeerUpdated).toHaveBeenCalledWith(
        expect.any(String),
        'Phone 1',
        undefined,
        'c1',
        undefined,
      );
    },
  );

  it('applies identify from the tracker channel to the matching connection only', () => {
    const trackerPeer = openTrackerChannel();
    connectPhone(trackerPeer);
    trackerPeer.receive({ type: 'identify', connectionId: 'zzz', name: 'Nobody' });
    expect(callbacks.onPeerUpdated).not.toHaveBeenCalled();
    trackerPeer.receive({ type: 'identify', connectionId: 'c1', name: 'Ann', hue: 10 });
    expect(callbacks.onPeerUpdated).toHaveBeenCalledTimes(1);
  });

  it('replaces an older peer of the same device', () => {
    const phoneA = connectPhone(openTrackerChannel('tp-a'), 'ca');
    phoneA.receive({ type: 'identify', name: 'Ann', hue: 1, deviceId: 'd1' });
    phoneA.receive({ type: 'pong', t: Date.now() - 50 });
    const peerIdA = callbacks.onPeerCreated.mock.calls[0][0] as string;
    expect(manager.getRttMs(peerIdA)).toBe(50);
    const phoneB = connectPhone(openTrackerChannel('tp-b'), 'cb');
    phoneB.receive({ type: 'identify', name: 'Ann', hue: 1, deviceId: 'd1' });
    expect(phoneA.destroyed).toBe(true);
    expect(callbacks.onPeerRemoved).toHaveBeenCalledTimes(1);
    expect(manager.getRttMs(peerIdA)).toBeNull();
  });

  it('hands application messages to every listener, never ping/pong', () => {
    const dataPeer = connectPhone(openTrackerChannel());
    const received: WireMessage[] = [];
    manager.on('message', (_peerId, message) => received.push(message));
    const dynamic = vi.fn();
    manager.onMessage = dynamic;

    dataPeer.receive({ type: 'pong', t: Date.now() });
    dataPeer.receive({ type: 'ping', t: 1 });
    dataPeer.receive({ type: 'pitch', seq: 1 });

    expect(received).toEqual([{ type: 'pitch', seq: 1 }]);
    expect(callbacks.onMessage).toHaveBeenCalledTimes(1);
    expect(dynamic).toHaveBeenCalledTimes(1);
  });

  it('logs a throwing handler; the others and the rest of the chunk still arrive (#1457)', () => {
    const dataPeer = connectPhone(openTrackerChannel());
    const failure = new Error('game bug');
    const fail = () => {
      throw failure;
    };
    callbacks.onMessage.mockImplementationOnce(fail);
    manager.on('message', fail);
    const second = vi.fn();
    manager.on('message', second);
    const dynamic = vi.fn();
    manager.onMessage = dynamic;

    dataPeer.emit('data', '{"type":"first"}\n{"type":"next"}\n');

    for (const handler of [callbacks.onMessage, second, dynamic]) {
      expect(handler.mock.calls.map(([, message]) => message)).toEqual([
        { type: 'first' },
        { type: 'next' },
      ]);
    }
    const logged = (type: string) => ['[WebRTCHostManager] Message handler failed:', type, failure];
    expect(vi.mocked(console.error).mock.calls).toEqual([
      logged('first'), // callbacks.onMessage
      logged('first'),
      logged('next'),
    ]);
  });

  it('logs a failing identity update and goes on with the chunk (#1457)', () => {
    const dataPeer = connectPhone(openTrackerChannel());
    const failure = new Error('roster bug');
    callbacks.onPeerUpdated.mockImplementationOnce(() => {
      throw failure;
    });

    dataPeer.emit('data', '{"type":"identify","name":"Ann","hue":3}\n{"type":"next"}\n');

    expect(console.error).toHaveBeenCalledWith(
      '[WebRTCHostManager] Message handler failed:',
      'identify',
      failure,
    );
    expect(callbacks.onMessage).toHaveBeenCalledWith(expect.any(String), { type: 'next' });
  });

  it('lets a subclass consume data and tracker messages', () => {
    class Custom extends WebRTCHostManager {
      handleCustomWebRTCMessage(message: WireMessage) {
        return message.type === 'mine';
      }
      handleCustomTrackerMessage(message: WireMessage) {
        return message.type === 'tracker_mine';
      }
    }
    const custom = new Custom('p', ['wss://t.example'], callbacks);
    const listener = vi.fn();
    custom.on('message', listener);
    return custom.start().then(() => {
      const trackerPeer = new FakePeer() as InstanceType<typeof FakePeer> & { id: string };
      trackerPeer.id = 'tp-c';
      trackerPeer.connected = true;
      FakeTracker.last!.emit('peer', trackerPeer);
      trackerPeer.receive({ type: 'tracker_mine', connectionId: 'c9', signal: { type: 'offer' } });
      expect(FakePeer.created.at(-1)).toBe(trackerPeer); // no data peer was started
      const dataPeer = connectPhone(trackerPeer);
      dataPeer.receive({ type: 'mine' });
      dataPeer.receive({ type: 'other' });
      expect(listener).toHaveBeenCalledTimes(1);
      custom.stop();
    });
  });

  it('sends JSON to one peer or all connected peers', () => {
    const phoneA = connectPhone(openTrackerChannel('tp-a'), 'ca');
    const phoneB = connectPhone(openTrackerChannel('tp-b'), 'cb');
    const peerId = [
      ...(manager as unknown as { peers: Map<string, RemotePeerBase> }).peers.keys(),
    ][0];

    expect(manager.sendToPeer(peerId, { type: 'hello' })).toBe(true);
    expect(phoneA.sentMessages().at(-1)).toEqual({ type: 'hello' });

    manager.broadcast({ type: 'all' });
    expect(phoneA.sentMessages().at(-1)).toEqual({ type: 'all' });
    expect(phoneB.sentMessages().at(-1)).toEqual({ type: 'all' });

    phoneB.receive({ type: 'identify', name: 'TV', hue: 0, deviceId: 'screen-tv' });
    manager.broadcast({ type: 'some' }, (peer) => peer.deviceId !== 'screen-tv');
    expect(phoneA.sentMessages().at(-1)).toEqual({ type: 'some' });
    expect(phoneB.sentMessages().at(-1)).not.toEqual({ type: 'some' });

    expect(manager.sendToPeer('missing', { type: 'lost' })).toBe(false);
    expect(console.warn).toHaveBeenCalled();
  });

  it.each(['tracker', 'data'])('refuses a foreign device id on the %s channel (#2190)', (way) => {
    const claim = { type: 'identify', deviceId: `dev-${way}`, connectionId: 'c1' };
    const owner = connectPhone(openTrackerChannel('tp-a'));
    owner.receive({ ...claim, secret: '1'.repeat(32) });
    const channel = openTrackerChannel('tp-b');
    const other = connectPhone(channel);
    (way === 'tracker' ? channel : other).receive({ ...claim, secret: '2'.repeat(32) });
    expect(owner.destroyed).toBe(false);
    expect(callbacks.onPeerUpdated.mock.lastCall?.[4]).toBeUndefined();
    expect(callbacks.onPeerUpdated).toHaveBeenCalledTimes(2);
  });

  it('says how much waits for a peer and when its connection refuses a message (#2270)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const phone = connectPhone(openTrackerChannel());
    const [peerId] = (manager as unknown as { peers: Map<string, RemotePeerBase> }).peers.keys();
    phone.bufferSize = 1000;
    expect(manager.bufferedAmount(peerId)).toBe(1000);
    phone.send = () => {
      throw new Error('RTCDataChannel send queue is full');
    };
    expect(manager.sendToPeer(peerId, { type: 'b' })).toBe(false);
    expect(manager.bufferedAmount('missing')).toBeNull();
  });

  it('pings phones and drops one that went silent', () => {
    const dataPeer = connectPhone(openTrackerChannel());
    vi.advanceTimersByTime(1000);
    expect(dataPeer.sentMessages().some((m) => m.type === 'ping')).toBe(true);

    vi.advanceTimersByTime(PEER_TIMEOUT_MS);
    expect(dataPeer.destroyed).toBe(true);
    expect(callbacks.onPeerDisconnected).toHaveBeenCalledTimes(1);
  });

  it('removes a peer when its data channel closes or errors', () => {
    const dataPeer = connectPhone(openTrackerChannel('tp-a'), 'ca');
    dataPeer.emit('close');
    expect(callbacks.onPeerDisconnected).toHaveBeenCalledTimes(1);

    const second = connectPhone(openTrackerChannel('tp-b'), 'cb');
    second.emit('error', new Error('ice failed'));
    expect(callbacks.onPeerDisconnected).toHaveBeenCalledTimes(2);
  });

  it('stop destroys the tracker client and every peer', () => {
    const dataPeer = connectPhone(openTrackerChannel());
    manager.stop();
    expect(FakeTracker.last!.stopped).toBe(true);
    expect(FakeTracker.last!.destroyed).toBe(true);
    expect(dataPeer.destroyed).toBe(true);
    expect(callbacks.onPeerRemoved).toHaveBeenCalledTimes(1);
  });
});
