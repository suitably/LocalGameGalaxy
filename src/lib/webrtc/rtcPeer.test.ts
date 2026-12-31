import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The browser side only: `@thaunknown/simple-peer` and `bittorrent-tracker` are the real packages. */
vi.mock('webrtc-polyfill', async () => (await import('./fakeRtc')).fakeWebrtcPolyfill);

import WebSocketTracker from 'bittorrent-tracker/websocket-tracker';
import { FakePeerConnection } from './fakeRtc';
import { RtcPeer } from './rtcPeer';

const peers = {
  'data peer': () => new RtcPeer({ initiator: true }),
  /** Created by the tracker client's own code, so with its copy of the package. */
  'tracker peer': () =>
    WebSocketTracker.prototype._createPeer.call(
      { client: { emit: () => true } },
      { initiator: true },
    ),
};

async function connectedPeer(create: () => RtcPeer) {
  const peer = create();
  const pc = FakePeerConnection.last;
  const events: string[] = [];
  for (const name of ['connect', 'error', 'close']) peer.on(name, () => events.push(name));
  pc.open();
  await vi.advanceTimersByTimeAsync(10);
  expect(events).toEqual(['connect']);
  events.length = 0;
  return { peer, pc, events };
}

describe.each(Object.entries(peers))('%s', (_kind, create) => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it.each<[string, string[], (c: Awaited<ReturnType<typeof connectedPeer>>) => void]>([
    ['the channel closes', ['close'], ({ pc }) => pc.channel.onclose?.()],
    [
      'the channel fails because the other side went away',
      ['error', 'close'],
      ({ pc }) => pc.abort(),
    ],
    ['ICE fails', ['error', 'close'], ({ pc }) => pc.ice('failed')],
    ['a signal is invalid', ['error', 'close'], ({ peer }) => peer.signal({})],
    ['the app destroys it', ['close'], ({ peer }) => peer.destroy()],
  ])('ends with `close` once when %s', async (_name, expected, end) => {
    const c = await connectedPeer(create);
    end(c);
    await vi.advanceTimersByTimeAsync(10);
    expect(c.events).toEqual(expected);
    expect(c.peer.destroyed).toBe(true);
    expect(c.peer.connected).toBe(false);
    expect(c.pc.closeCalls).toBe(1);

    c.peer.destroy();
    await vi.advanceTimersByTimeAsync(2000);
    expect(c.events).toEqual(expected);
  });

  it('says how much waits in its channel, which `WebRTCHostManager` relies on (#2270)', async () => {
    const { peer, pc } = await connectedPeer(create);
    expect(peer.bufferSize).toBe(0);
    pc.channel.bufferedAmount = 1234;
    expect(peer.bufferSize).toBe(1234);
  });

  it('delivers text messages as bytes', async () => {
    const { peer, pc } = await connectedPeer(create);
    const received: string[] = [];
    peer.on('data', (data) =>
      received.push(typeof data === 'string' ? data : new TextDecoder().decode(data)),
    );
    pc.channel.onmessage?.({ data: '{"type":"ping"}' });
    pc.channel.onmessage?.({ data: '{"type":"pong"}' });
    await vi.advanceTimersByTimeAsync(10);
    expect(received).toEqual(['{"type":"ping"}', '{"type":"pong"}']);
  });

  it('ignores a signal in the same tick when the browser refuses the connection', async () => {
    FakePeerConnection.refuse = true;
    const peer = create();
    FakePeerConnection.refuse = false;
    const events: string[] = [];
    for (const name of ['error', 'close']) peer.on(name, () => events.push(name));
    expect(() => peer.signal({ type: 'offer', sdp: 'v=0' })).not.toThrow();
    await vi.advanceTimersByTimeAsync(10);
    expect(events).toEqual(['error', 'close']);
  });

  it('ends with `close` when it fails before it ever connected', async () => {
    const peer = create();
    const events: string[] = [];
    for (const name of ['error', 'close']) peer.on(name, () => events.push(name));
    FakePeerConnection.last.ice('failed');
    await vi.advanceTimersByTimeAsync(10);
    expect(events).toEqual(['error', 'close']);
    expect(peer.destroyed).toBe(true);
    expect(() => peer.signal({ type: 'answer', sdp: 'late' })).not.toThrow();
  });
});
