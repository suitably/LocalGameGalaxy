import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHUNK_CHARS } from '../qrLink/chunking';
import { FakeChannel } from '../qrLink/fakePeerConnection';
import type { PeerConnectionLike } from '../qrLink/peerConnectionLike';
import type { DirectJoin } from '../logic/directJoin';
import { DirectClientLink, type DirectClientState } from './directClientLink';

const JOIN: DirectJoin = {
  addresses: ['192.168.1.20'],
  port: 47800,
  certHash: 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8',
};
const WELCOME = '{"t":"welcome"}';

type Listener = (event: Event) => void;

/** A peer connection whose far end is the test: `listener` is the listener's side of the channel. */
class GuestPeer implements PeerConnectionLike {
  localDescription: { sdp: string } | null = null;
  iceGatheringState = 'new';
  connectionState = 'new';
  remote: { type: 'offer' | 'answer'; sdp: string } | null = null;
  closed = false;
  readonly channel = new FakeChannel();
  readonly listener = new FakeChannel();
  readonly sent: string[] = [];
  private readonly listeners = new Map<string, Listener[]>();

  constructor() {
    this.channel.other = this.listener;
    this.listener.other = this.channel;
    this.listener.addEventListener('message', (event) => {
      this.sent.push((event as unknown as { data: string }).data);
    });
  }
  createDataChannel(): FakeChannel {
    return this.channel;
  }
  setLocalDescription(): Promise<void> {
    this.localDescription = {
      sdp: `v=0\r\na=ice-ufrag:Ab12\r\na=ice-pwd:abcdefghijklmnopqrstuv+/\r\n`,
    };
    return Promise.resolve();
  }
  setRemoteDescription(description: { type: 'offer' | 'answer'; sdp: string }): Promise<void> {
    this.remote = description;
    return Promise.resolve();
  }
  close(): void {
    this.closed = true;
  }
  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  /** The listener answered: the channel opens. */
  connect(): void {
    this.channel.open();
  }
  fail(): void {
    this.connectionState = 'failed';
    for (const listener of this.listeners.get('connectionstatechange') ?? []) {
      listener({ type: 'connectionstatechange' } as Event);
    }
  }
}

function guestSetup(hello: unknown = { room: 'r1', id: 'anna' }, connectTimeoutMs = 1000) {
  const peers: GuestPeer[] = [];
  const link = new DirectClientLink({
    join: JOIN,
    hello,
    retryMs: [100, 200],
    connectTimeoutMs,
    createPeer: () => {
      const peer = new GuestPeer();
      peers.push(peer);
      return peer;
    },
  });
  const states: DirectClientState[] = [];
  link.onState((state) => states.push(state));
  return { link, peers, states };
}

describe('DirectClientLink', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('applies its own offer unchanged and builds the answer from the join data', async () => {
    const { link, peers } = guestSetup();
    link.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(peers[0].remote?.type).toBe('answer');
    expect(peers[0].remote?.sdp).toContain('a=ice-ufrag:wd1/abcdefghijklmnopqrstuv+/');
    expect(peers[0].remote?.sdp).toContain(' 192.168.1.20 47800 typ host');
    expect(link.state).toBe('connecting');
  });

  it('sends the hello first and is open only after the welcome', async () => {
    const { link, peers, states } = guestSetup();
    const received: unknown[] = [];
    link.onMessage((data) => received.push(data));
    link.start();
    await vi.advanceTimersByTimeAsync(0);
    peers[0].connect();
    expect(peers[0].sent).toEqual(['{"room":"r1","id":"anna"}']);
    expect(link.state).toBe('connecting');
    link.send({ early: true });
    expect(peers[0].sent).toHaveLength(1);

    peers[0].listener.send(WELCOME);
    expect(link.state).toBe('open');
    expect(received).toEqual([]);
    peers[0].listener.send('{"type":"room","n":1}');
    expect(received).toEqual([{ type: 'room', n: 1 }]);
    link.send({ move: 7 });
    expect(peers[0].sent[1]).toBe('{"move":7}');
    expect(states).toEqual(['connecting', 'open']);
  });

  it('sends the hello once more if no welcome comes, and never after it', async () => {
    const { link, peers } = guestSetup(undefined, 10_000);
    link.start();
    await vi.advanceTimersByTimeAsync(0);
    peers[0].connect();
    await vi.advanceTimersByTimeAsync(1000);
    expect(peers[0].sent).toEqual(Array(2).fill('{"room":"r1","id":"anna"}'));
    peers[0].listener.send(WELCOME);
    await vi.advanceTimersByTimeAsync(5000);
    expect(peers[0].sent).toHaveLength(2);
    link.close();

    const quick = guestSetup();
    quick.link.start();
    await vi.advanceTimersByTimeAsync(0);
    quick.peers[0].connect();
    quick.peers[0].listener.send(WELCOME);
    await vi.advanceTimersByTimeAsync(5000);
    expect(quick.peers[0].sent).toHaveLength(1);
  });

  it('joins the frames of a large message from the host', async () => {
    const { link, peers } = guestSetup();
    const received: unknown[] = [];
    link.onMessage((data) => received.push(data));
    link.start();
    await vi.advanceTimersByTimeAsync(0);
    peers[0].connect();
    peers[0].listener.send(WELCOME);
    const text = JSON.stringify({ big: 'x'.repeat(CHUNK_CHARS + 10) });
    peers[0].listener.send(`#m1:0:2:${text.slice(0, CHUNK_CHARS)}`);
    expect(received).toEqual([]);
    peers[0].listener.send(`#m1:1:2:${text.slice(CHUNK_CHARS)}`);
    expect(received).toEqual([JSON.parse(text)]);
  });

  it('reconnects with a growing pause after a lost connection and says hello again', async () => {
    const { link, peers, states } = guestSetup();
    link.start();
    await vi.advanceTimersByTimeAsync(0);
    peers[0].connect();
    peers[0].listener.send(WELCOME);
    peers[0].fail();
    expect(link.state).toBe('waiting');
    expect(peers[0].closed).toBe(true);

    await vi.advanceTimersByTimeAsync(100);
    expect(peers).toHaveLength(2);
    peers[1].fail();
    expect(link.failures).toBe(2);
    await vi.advanceTimersByTimeAsync(199);
    expect(peers).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(peers).toHaveLength(3);
    peers[2].connect();
    peers[2].listener.send(WELCOME);
    expect(peers[2].sent).toEqual(['{"room":"r1","id":"anna"}']);
    expect(link.failures).toBe(0);
    expect(states).toEqual([
      'connecting',
      'open',
      'waiting',
      'connecting',
      'waiting',
      'connecting',
      'open',
    ]);
  });

  it('retries when the listener does not answer in time', async () => {
    const { link, peers } = guestSetup();
    link.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(link.state).toBe('waiting');
    await vi.advanceTimersByTimeAsync(100);
    expect(peers).toHaveLength(2);
  });

  it('retries when the host page rejects it (the channel closes without a welcome)', async () => {
    const { link, peers } = guestSetup();
    link.start();
    await vi.advanceTimersByTimeAsync(0);
    peers[0].connect();
    peers[0].listener.close();
    expect(link.state).toBe('waiting');
    expect(link.failures).toBe(1);
  });

  it('keeps retrying when no peer connection can be created', async () => {
    let attempts = 0;
    const link = new DirectClientLink({
      join: JOIN,
      hello: {},
      retryMs: [100],
      createPeer: () => {
        attempts += 1;
        throw new Error('no WebRTC');
      },
    });
    link.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(link.state).toBe('waiting');
    await vi.advanceTimersByTimeAsync(100);
    expect(attempts).toBe(2);
    link.close();
  });

  it('slows down, without giving up, when the host was never reached', async () => {
    const { link, peers } = guestSetup();
    link.start();
    await vi.advanceTimersByTimeAsync(0);
    peers[0].fail();
    await vi.advanceTimersByTimeAsync(100);
    peers[1].fail();
    await vi.advanceTimersByTimeAsync(200);
    peers[2].fail();
    expect(link.failures).toBe(3);
    await vi.advanceTimersByTimeAsync(59_999);
    expect(peers).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(peers).toHaveLength(4);
    expect(link.everOpen).toBe(false);

    // Once open, a lost connection is retried quickly again, however often it fails.
    peers[3].connect();
    peers[3].listener.send(WELCOME);
    expect(link.everOpen).toBe(true);
    peers[3].fail();
    await vi.advanceTimersByTimeAsync(100);
    peers[4].fail();
    await vi.advanceTimersByTimeAsync(200);
    peers[5].fail();
    expect(link.failures).toBe(3);
    await vi.advanceTimersByTimeAsync(200);
    expect(peers).toHaveLength(7);
    link.close();
  });

  it('stops for good on close()', async () => {
    const { link, peers } = guestSetup();
    link.start();
    await vi.advanceTimersByTimeAsync(0);
    peers[0].fail();
    link.close();
    await vi.advanceTimersByTimeAsync(5000);
    expect(peers).toHaveLength(1);
    expect(link.state).toBe('closed');
    link.start();
    expect(link.state).toBe('closed');
  });

  it.each([
    ['ASCII', 'x'.repeat(2001)],
    ['two bytes per character', 'ü'.repeat(1001)],
  ])('does not start with a hello the listener would refuse (%s)', (_name, text) => {
    const { link, peers } = guestSetup({ text });
    link.start();
    expect(link.state).toBe('closed');
    expect(peers).toHaveLength(0);
  });
});
