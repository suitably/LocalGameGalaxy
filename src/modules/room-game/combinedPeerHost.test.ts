import { describe, expect, it, vi } from 'vitest';
import { createCombinedPeerHost } from './combinedPeerHost';
import type { PeerHostLike } from './peerTransport';
import { createMemoryTransport } from './roomTransport';
import { addRoomStarHost, createStarAwareTransport, isRoomStarConnected } from './roomStar';

/** A manager with fixed peers; `received` / `connect` simulate its phones. */
function fakeManager(peers: { peerId: string; deviceId?: string }[]) {
  const sent: [string, unknown][] = [];
  const messageListeners = new Set<(peerId: string, data: unknown) => void>();
  const connectListeners = new Set<(peerId: string) => void>();
  const backListeners = new Set<() => void>();
  const manager: PeerHostLike = {
    on: (_event, fn) => {
      messageListeners.add(fn);
      return () => messageListeners.delete(fn);
    },
    onPeerConnected: (fn) => {
      connectListeners.add(fn);
      return () => connectListeners.delete(fn);
    },
    onBack: (fn) => {
      backListeners.add(fn);
      return () => backListeners.delete(fn);
    },
    sendToPeer: (peerId, data) => void sent.push([peerId, data]),
    broadcast: (data) => peers.forEach((p) => sent.push([p.peerId, data])),
    getConnectedPeers: () => peers,
  };
  return {
    manager,
    sent,
    received: (peerId: string, data: unknown) => messageListeners.forEach((fn) => fn(peerId, data)),
    connect: (peerId: string) => connectListeners.forEach((fn) => fn(peerId)),
    back: () => backListeners.forEach((fn) => fn()),
    listeners: () => messageListeners.size + connectListeners.size + backListeners.size,
  };
}

describe('combined peer host', () => {
  it('fans out to every manager and keeps peer ids apart', () => {
    const a = fakeManager([{ peerId: 'p1', deviceId: 'anna' }]);
    const b = fakeManager([{ peerId: 'p1', deviceId: 'ben' }]);
    const combined = createCombinedPeerHost();
    combined.add(a.manager);
    combined.add(b.manager);
    expect(combined.size).toBe(2);
    expect(combined.getConnectedPeers()).toEqual([
      { peerId: '1:p1', deviceId: 'anna' },
      { peerId: '2:p1', deviceId: 'ben' },
    ]);

    combined.broadcast('all');
    combined.sendToPeer('2:p1', 'ben only');
    combined.sendToPeer('9:p1', 'nobody');
    expect(a.sent).toEqual([['p1', 'all']]);
    expect(b.sent).toEqual([
      ['p1', 'all'],
      ['p1', 'ben only'],
    ]);
  });

  it('reports messages and new peers of every manager, until it is removed', () => {
    const a = fakeManager([]);
    const b = fakeManager([]);
    const combined = createCombinedPeerHost();
    combined.add(a.manager);
    const removeB = combined.add(b.manager);
    const messages = vi.fn();
    const connects = vi.fn();
    combined.on('message', messages);
    const stop = combined.onPeerConnected(connects);

    a.received('p1', 'x');
    b.received('p7', 'y');
    b.connect('p7');
    expect(messages.mock.calls).toEqual([
      ['1:p1', 'x'],
      ['2:p7', 'y'],
    ]);
    expect(connects.mock.calls).toEqual([['2:p7']]);

    removeB();
    expect(b.listeners()).toBe(0);
    expect(combined.size).toBe(1);
    stop();
    a.connect('p1');
    expect(connects).toHaveBeenCalledTimes(1);
  });
});

describe('addRoomStarHost', () => {
  it('forms one star from two managers and ends it with the last one', () => {
    const qr = fakeManager([{ peerId: 'p1', deviceId: 'anna' }]);
    const listener = fakeManager([{ peerId: 'p1', deviceId: 'ben' }]);
    const base = createMemoryTransport();
    const none = { publish: () => undefined, subscribe: () => () => undefined };
    const transport = createStarAwareTransport('MULTI1', base, none);
    const got: unknown[] = [];
    transport.subscribe('game', (msg) => got.push(msg));

    const leaveQr = addRoomStarHost('MULTI1', 'host', qr.manager);
    const leaveListener = addRoomStarHost('MULTI1', 'host', listener.manager);
    expect(isRoomStarConnected('MULTI1')).toBe(true);

    transport.publish('game', { kind: 'state', n: 1 });
    const envelope = { type: 'room', channel: 'game', msg: { kind: 'state', n: 1 } };
    expect(qr.sent).toEqual([['p1', envelope]]);
    expect(listener.sent).toEqual([['p1', envelope]]);

    // A path B guest's message is relayed to the path A guest, stamped with its device id.
    qr.received('p1', { type: 'room', channel: 'game', msg: { kind: 'action', from: 'x' } });
    const relayed = { type: 'room', channel: 'game', msg: { kind: 'action', from: 'anna' } };
    expect(listener.sent.at(-1)).toEqual(['p1', relayed]);
    expect(qr.sent).toHaveLength(1);
    expect(got).toContainEqual({ kind: 'action', from: 'anna' });

    leaveQr();
    expect(isRoomStarConnected('MULTI1')).toBe(true);
    leaveListener();
    expect(isRoomStarConnected('MULTI1')).toBe(false);
  });

  it('tells the host when one of its managers reaches its guests again (#2162)', () => {
    const listener = fakeManager([]);
    const none = { publish: () => undefined, subscribe: () => () => undefined };
    const transport = createStarAwareTransport('MULTI2', createMemoryTransport(), none);
    const told = vi.fn();
    const stop = transport.onBack?.(told);
    const leave = addRoomStarHost('MULTI2', 'host', listener.manager);
    // A new star or a joining guest is no outage.
    listener.connect('p1');
    expect(told).not.toHaveBeenCalled();
    listener.back();
    expect(told).toHaveBeenCalledTimes(1);

    stop?.();
    listener.back();
    leave();
    expect(told).toHaveBeenCalledTimes(1);
    expect(listener.listeners()).toBe(0);
  });
});
