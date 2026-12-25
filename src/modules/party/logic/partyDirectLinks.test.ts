import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SocketLike } from '../../../lib/webrtc/directLink/listenerHostLink';
import { formatDirectJoin, type DirectJoin } from '../../../lib/webrtc/logic/directJoin';
import type { PeerConnectionLike } from '../../../lib/webrtc/qrLink/peerConnectionLike';
import { FakeChannel } from '../../../lib/webrtc/qrLink/fakePeerConnection';
import { flushAsync } from '../../../lib/testing/flushAsync';
import { generateRoomKey, setRoomKey } from '../../sync';
import { watchPartyDirectHandover } from './partyDirectHandover';
import { createDirectHello } from './partyDirectHello';
import {
  closePartyDirectLinks,
  currentPartyDirectGuest,
  currentPartyDirectHost,
  openPartyDirectHost,
  recallPartyDirectJoin,
  resumePartyDirectLinks,
  startPartyDirectGuest,
  subscribePartyDirectLinks,
} from './partyDirectLinks';

const JOIN: DirectJoin = {
  addresses: ['192.168.1.20'],
  port: 47800,
  certHash: 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8',
};
const ACCESS = { join: JOIN, controlUrl: 'ws://127.0.0.1:41234/host?token=tttttttttttttttttttt' };

type Listener = (event: Event) => void;

class FakeSocket implements SocketLike {
  readonly sent: Record<string, unknown>[] = [];
  closed = false;
  private readonly listeners = new Map<string, Listener[]>();
  send(data: string): void {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
  close(): void {
    this.closed = true;
  }
  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  emit(type: string, data?: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener({ type, data: JSON.stringify(data) } as unknown as Event);
    }
  }
}

/** A peer connection that never reaches a listener. */
const idlePeer = (): PeerConnectionLike => ({
  localDescription: { sdp: 'v=0\r\na=ice-pwd:abcdefghijklmnopqrstuv+/\r\n' },
  iceGatheringState: 'new',
  connectionState: 'new',
  createDataChannel: () => new FakeChannel(),
  setLocalDescription: () => Promise.resolve(),
  setRemoteDescription: () => Promise.resolve(),
  close: () => undefined,
  addEventListener: () => undefined,
});

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

afterEach(() => {
  closePartyDirectLinks();
});

describe('party direct host', () => {
  it('admits guests that hold the room key and counts them', async () => {
    const key = generateRoomKey();
    setRoomKey('sealed', key, 'session');
    const sockets: FakeSocket[] = [];
    const host = openPartyDirectHost('sealed', 'host', ACCESS, () => {
      sockets.push(new FakeSocket());
      return sockets[0];
    });
    expect(host.join).toEqual(JOIN);
    expect(currentPartyDirectHost('sealed')).toBe(host);
    expect(openPartyDirectHost('sealed', 'host', ACCESS)).toBe(host);
    sockets[0].emit('open');
    expect(host.getSnapshot().state).toBe('open');

    const hello = async (peer: number, id: string, withKey: string | null) => ({
      t: 'hello',
      peer,
      data: JSON.stringify(await createDirectHello('sealed', id, withKey)),
    });
    sockets[0].emit('message', await hello(1, 'anna', key));
    sockets[0].emit('message', await hello(2, 'eve', generateRoomKey()));
    sockets[0].emit('message', await hello(3, 'nokey', null));
    // WebCrypto checks the proofs, outside the microtask queue.
    await vi.waitFor(() => expect(sockets[0].sent).toHaveLength(3));
    expect(sockets[0].sent).toEqual(
      expect.arrayContaining([
        { t: 'admit', peer: 1, id: 'anna' },
        { t: 'drop', peer: 2 },
        { t: 'drop', peer: 3 },
      ]),
    );
    expect(host.getSnapshot().guests).toBe(1);
    sockets[0].emit('message', { t: 'left', id: 'anna' });
    expect(host.getSnapshot().guests).toBe(0);
  });

  it('is replaced by the host of another room and closed on leaving', () => {
    const sockets: FakeSocket[] = [];
    const create = () => {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket;
    };
    const changes = vi.fn();
    const stop = subscribePartyDirectLinks(changes);
    openPartyDirectHost('room1', 'host', ACCESS, create);
    openPartyDirectHost('room2', 'host', ACCESS, create);
    expect(sockets[0].closed).toBe(true);
    expect(currentPartyDirectHost('room1')).toBeNull();
    closePartyDirectLinks();
    expect(sockets[1].closed).toBe(true);
    expect(currentPartyDirectHost('room2')).toBeNull();
    expect(changes).toHaveBeenCalledTimes(3);
    stop();
  });
});

describe('a listener that restarted (#1774)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('is found again; the invite link and the announcement get its new addresses', async () => {
    const controlUrl = 'ws://127.0.0.1:50000/host?token=uuuuuuuuuuuuuuuuuuuu';
    const join = { ...JOIN, addresses: ['192.168.1.99'] };
    const announced = vi.fn();
    vi.stubGlobal('RTCPeerConnection', class {});
    const stop = watchPartyDirectHandover({
      roomId: 'room1',
      myId: 'host',
      hostId: 'host',
      onState: () => () => undefined,
      onHostPing: () => () => undefined,
      setHostJoin: announced,
      findListener: () => Promise.resolve(ACCESS),
    });
    const create = (url: string) => {
      const socket = new FakeSocket();
      setTimeout(() => socket.emit(url === controlUrl ? 'open' : 'error'), 0);
      return socket;
    };
    const host = openPartyDirectHost('room1', 'host', ACCESS, create, () =>
      Promise.resolve({ join, controlUrl }),
    );
    await vi.advanceTimersByTimeAsync(10_000);
    expect(host.getSnapshot().state).toBe('open');
    expect(host.join).toEqual(join);
    expect(announced).toHaveBeenLastCalledWith(formatDirectJoin(join));
    stop();
    vi.unstubAllGlobals();
  });
});

describe('listener of the Android app', () => {
  it('uses the connection the listener brings instead of a WebSocket', () => {
    const socket = new FakeSocket();
    const createSocket = vi.fn(() => socket);
    openPartyDirectHost('room1', 'host', { ...ACCESS, createSocket });
    expect(createSocket).toHaveBeenCalledWith(ACCESS.controlUrl);
    closePartyDirectLinks();
    expect(socket.closed).toBe(true);
  });
});

describe('party direct guest', () => {
  it('remembers the join data for a reload and forgets it on leaving', async () => {
    expect(recallPartyDirectJoin('room1')).toBeNull();
    const guest = startPartyDirectGuest('room1', 'anna', JOIN, idlePeer);
    await flushAsync();
    expect(currentPartyDirectGuest('room1')).toBe(guest);
    expect(guest.getSnapshot().state).toBe('connecting');
    expect(recallPartyDirectJoin('room1')).toEqual(JOIN);
    expect(recallPartyDirectJoin('room2')).toBeNull();

    closePartyDirectLinks();
    expect(currentPartyDirectGuest('room1')).toBeNull();
    expect(recallPartyDirectJoin('room1')).toBeNull();
    expect(guest.getSnapshot().state).toBe('closed');
  });

  it('counts failed attempts in its snapshot', async () => {
    const broken = (): PeerConnectionLike => {
      throw new Error('no WebRTC');
    };
    const guest = startPartyDirectGuest('room1', 'anna', JOIN, broken);
    await flushAsync();
    expect(guest.getSnapshot()).toEqual({ state: 'waiting', failures: 1, everOpen: false });
  });

  it('follows the host to another listener', async () => {
    const first = startPartyDirectGuest('room1', 'anna', JOIN, idlePeer);
    await flushAsync();
    const other = { ...JOIN, addresses: ['192.168.1.30'] };
    const second = startPartyDirectGuest('room1', 'anna', other, idlePeer);
    await flushAsync();
    expect(first.getSnapshot().state).toBe('closed');
    expect(currentPartyDirectGuest('room1')).toBe(second);
    expect(recallPartyDirectJoin('room1')).toEqual(other);
  });
});

describe('resumePartyDirectLinks', () => {
  const withWebRtc = () => vi.stubGlobal('RTCPeerConnection', function RTCPeerConnection() {});
  afterEach(() => vi.unstubAllGlobals());

  it('asks the server once per room for a host and opens the listener connection', async () => {
    withWebRtc();
    vi.stubGlobal('WebSocket', FakeSocket);
    const find = vi.fn().mockResolvedValue(ACCESS);
    resumePartyDirectLinks('room1', 'host', true, find);
    resumePartyDirectLinks('room1', 'host', true, find);
    await flushAsync();
    expect(find).toHaveBeenCalledTimes(1);
    expect(currentPartyDirectHost('room1')?.join).toEqual(JOIN);
  });

  it('asks again on a later page when there was no listener', async () => {
    withWebRtc();
    const find = vi.fn().mockResolvedValue(null);
    resumePartyDirectLinks('room1', 'host', true, find);
    await flushAsync();
    resumePartyDirectLinks('room1', 'host', true, find);
    await flushAsync();
    expect(find).toHaveBeenCalledTimes(2);
    expect(currentPartyDirectHost('room1')).toBeNull();
  });

  it('does nothing for a guest without remembered join data or without WebRTC', async () => {
    const find = vi.fn().mockResolvedValue(ACCESS);
    resumePartyDirectLinks('room1', 'host', true, find);
    expect(find).not.toHaveBeenCalled();
    withWebRtc();
    resumePartyDirectLinks('room1', 'anna', false, find);
    await flushAsync();
    expect(find).not.toHaveBeenCalled();
    expect(currentPartyDirectGuest('room1')).toBeNull();
  });
});
