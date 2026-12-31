import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PEER_TIMEOUT_MS } from '../heartbeat';
import type { WireMessage } from '../trackerProtocol';
import { WebRTCHostManager } from '../WebRTCHostManager';
import { connectLinkedHost, type ClientLineLink, type HostLineLink } from './lineLink';

vi.mock('@thaunknown/simple-peer/lite.js', async () => ({
  default: (await import('../fakePeers')).FakePeer,
}));
vi.mock('bittorrent-tracker', async () => ({
  default: (await import('../fakePeers')).FakeTracker,
}));

/** A star of phones around one host, delivering at once. */
function fakeStar() {
  const toHost = new Set<(id: string, line: string) => void>();
  const gone = new Set<(id: string) => void>();
  const phones = new Map<string, Set<(line: string) => void>>();
  const refusing = { current: false };
  const add = <T>(set: Set<T>, entry: T) => {
    set.add(entry);
    return () => void set.delete(entry);
  };
  const sendLine = (id: string, line: string) => {
    if (refusing.current) return false;
    for (const fn of [...(phones.get(id) ?? [])]) fn(line);
    return true;
  };
  const host: HostLineLink = {
    onLine: (fn) => add(toHost, fn),
    onGone: (fn) => add(gone, fn),
    sendLine,
    bufferedAmount: () => 42,
    broadcastLine: (line) => [...phones.keys()].forEach((id) => sendLine(id, line)),
    deviceIdOf: (id) => `device-${id}`,
  };
  const phone = (id: string): ClientLineLink => {
    phones.set(id, new Set());
    return {
      onLine: (fn) => add(phones.get(id)!, fn),
      sendLine: (line) => {
        if (refusing.current) return false;
        [...toHost].forEach((fn) => fn(id, line));
        return true;
      },
    };
  };
  const cut = (id: string) => {
    phones.delete(id);
    [...gone].forEach((fn) => fn(id));
  };
  return { host, phone, cut, refusing };
}

function openPhone(link: ClientLineLink, name = 'Ada') {
  const events: string[] = [];
  const got: WireMessage[] = [];
  const session = connectLinkedHost(link, {
    partyId: 'ROOM',
    getIdentity: () => ({ name, hue: 10, deviceId: 'claimed' }),
    onConnected: () => events.push('connected'),
    onLost: () => events.push('lost'),
    onAppMessage: (message) => got.push(message),
  });
  return { session, events, got };
}

describe('phones over an existing connection', () => {
  let star: ReturnType<typeof fakeStar>;
  let manager: WebRTCHostManager;
  const onPeerUpdated = vi.fn();
  const onPeerDisconnected = vi.fn();
  const newManager = () => new WebRTCHostManager('ROOM', [], { onPeerUpdated, onPeerDisconnected });
  const names = () =>
    [...(manager as unknown as { peers: Map<string, { name: string }> }).peers.values()].map(
      (peer) => peer.name,
    );

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    star = fakeStar();
    manager = newManager();
  });
  afterEach(() => {
    manager.stop();
    vi.useRealTimers();
  });

  it('takes a phone, with the device id of the connection, and passes messages both ways', () => {
    manager.serveLink(star.host);
    const received: unknown[] = [];
    manager.on('message', (_id, message) => received.push(message));
    const phone = openPhone(star.phone('p1'));
    expect(phone.events).toEqual(['connected']);
    expect(names()).toEqual(['Ada']);
    const [peerId, , , , deviceId] = onPeerUpdated.mock.calls[0];
    expect(deviceId).toBe('device-p1');

    expect(phone.session.send({ type: 'pitch', seq: 0 })).toBe(true);
    expect(received).toEqual([{ type: 'pitch', seq: 0 }]);
    manager.sendToPeer(peerId, { type: 'one' });
    manager.broadcast({ type: 'all' });
    expect(phone.got).toEqual([{ type: 'one' }, { type: 'all' }]);
  });

  it('reports a message the connection refused', () => {
    manager.serveLink(star.host);
    const phone = openPhone(star.phone('p1'));
    star.refusing.current = true;
    expect(phone.session.send({ type: 'too-large' })).toBe(false);
  });

  it('tells the host what waits for a phone and whether a message went out (#2270)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    manager.serveLink(star.host);
    openPhone(star.phone('p1'));
    const [peerId] = onPeerUpdated.mock.calls[0];
    expect(manager.bufferedAmount(peerId)).toBe(42);
    expect(manager.sendToPeer(peerId, { type: 'one' })).toBe(true);
    star.refusing.current = true;
    expect(manager.sendToPeer(peerId, { type: 'two' })).toBe(false);
    star.refusing.current = false;
    star.cut('p1');
    expect(manager.bufferedAmount(peerId)).toBeNull();
    expect(manager.sendToPeer(peerId, { type: 'three' })).toBe(false);
  });

  it('measures the round trip and keeps a quiet phone', () => {
    manager.serveLink(star.host);
    const phone = openPhone(star.phone('p1'));
    vi.advanceTimersByTime(PEER_TIMEOUT_MS * 2);
    expect(names()).toHaveLength(1);
    expect(manager.getRttMs(onPeerUpdated.mock.calls[0][0])).toBe(0);
    expect(phone.events).toEqual(['connected']);
    expect(phone.got).toEqual([]);
  });

  it('is not connected and sends nothing before a host answers, whoever starts first', () => {
    const phone = openPhone(star.phone('p1'));
    expect(phone.session.send({ type: 'x' })).toBe(false);
    manager.serveLink(star.host);
    expect(phone.events).toEqual(['connected']);
    expect(names()).toEqual(['Ada']);
  });

  it('ignores a host of another party', () => {
    const other = new WebRTCHostManager('OTHER', []);
    other.serveLink(star.host);
    const phone = openPhone(star.phone('p1'));
    expect(phone.events).toEqual([]);
    other.stop();
  });

  it('starts over with a phone that reloaded, without leaving the old one behind', () => {
    manager.serveLink(star.host);
    openPhone(star.phone('p1'), 'Old');
    openPhone(star.phone('p1'), 'New');
    expect(names()).toEqual(['New']);
    expect(onPeerDisconnected).toHaveBeenCalledTimes(1);
  });

  it('takes the phones again after the host page reloaded without a goodbye', () => {
    const silent = fakeStar();
    manager.serveLink(silent.host);
    const phone = openPhone(silent.phone('p1'));
    manager = newManager();
    manager.serveLink(silent.host);
    expect(names()).toEqual(['Ada']);
    expect(phone.events).toEqual(['connected']);
  });

  it('tells the phone when the host stops, and finds the next host', () => {
    manager.serveLink(star.host);
    const phone = openPhone(star.phone('p1'));
    manager.stop();
    expect(phone.events).toEqual(['connected', 'lost']);
    manager = newManager();
    manager.serveLink(star.host);
    expect(phone.events).toEqual(['connected', 'lost', 'connected']);
  });

  it('notices a host that vanished without a goodbye', () => {
    const lines = new Set<(line: string) => void>();
    const phone = openPhone({ onLine: (fn) => (lines.add(fn), () => {}), sendLine: () => true });
    lines.forEach((fn) => fn(JSON.stringify({ type: 'host_hello', partyId: 'ROOM' })));
    vi.advanceTimersByTime(PEER_TIMEOUT_MS + 1000);
    expect(phone.events).toEqual(['connected', 'lost']);
    phone.session.stop();
  });

  it('drops a phone that says goodbye or whose connection is gone', () => {
    const stop = manager.serveLink(star.host);
    openPhone(star.phone('p1')).session.stop();
    expect(names()).toEqual([]);
    openPhone(star.phone('p2'));
    star.cut('p2');
    expect(names()).toEqual([]);
    const third = openPhone(star.phone('p3'));
    stop();
    expect(names()).toEqual([]);
    expect(third.events).toEqual(['connected', 'lost']);
  });
});
