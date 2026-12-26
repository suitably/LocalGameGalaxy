import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The browser side only: `@thaunknown/simple-peer` itself is the real package. */
const rtc = vi.hoisted(() => {
  class FakeChannel {
    label = 'data';
    readyState = 'open';
    bufferedAmount = 0;
    bufferedAmountLowThreshold = 0;
    onopen?: () => void;
    onclose?: () => void;
    onmessage?: (event: { data: unknown }) => void;
    onerror?: (event: { error: Error }) => void;
    send = vi.fn();
    close() {
      this.readyState = 'closed';
    }
  }
  class FakePeerConnection {
    static last: FakePeerConnection;
    channel = new FakeChannel();
    iceConnectionState = 'new';
    iceGatheringState = 'complete';
    connectionState = 'new';
    signalingState = 'stable';
    localDescription = null;
    oniceconnectionstatechange?: () => void;
    constructor() {
      FakePeerConnection.last = this;
    }
    createDataChannel = () => this.channel;
    createOffer = async () => ({ type: 'offer', sdp: 'v=0' });
    setLocalDescription = async () => {};
    getStats = async () => [{ id: 'pair', type: 'candidate-pair', selected: true }];
    close = vi.fn();
    ice(state: string) {
      this.iceConnectionState = state;
      this.oniceconnectionstatechange?.();
    }
  }
  return { FakePeerConnection };
});

vi.mock('webrtc-polyfill', () => ({
  RTCPeerConnection: rtc.FakePeerConnection,
  RTCSessionDescription: class {},
  RTCIceCandidate: class {},
}));

import { RtcPeer } from './rtcPeer';

async function connectedPeer() {
  const peer = new RtcPeer({ initiator: true });
  const pc = rtc.FakePeerConnection.last;
  const events: string[] = [];
  for (const name of ['connect', 'error', 'close']) peer.on(name, () => events.push(name));
  pc.ice('connected');
  pc.channel.onopen?.();
  await vi.advanceTimersByTimeAsync(10);
  expect(events).toEqual(['connect']);
  events.length = 0;
  return { peer, pc, events };
}

describe('RtcPeer', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it.each<[string, string[], (c: Awaited<ReturnType<typeof connectedPeer>>) => void]>([
    ['the channel closes', ['close'], ({ pc }) => pc.channel.onclose?.()],
    [
      'the channel fails because the other side went away',
      ['error', 'close'],
      ({ pc }) => pc.channel.onerror?.({ error: new Error('User-Initiated Abort') }),
    ],
    ['ICE fails', ['error', 'close'], ({ pc }) => pc.ice('failed')],
    ['a signal is invalid', ['error', 'close'], ({ peer }) => peer.signal({})],
    ['the app destroys it', ['close'], ({ peer }) => peer.destroy()],
  ])('ends with `close` once when %s', async (_name, expected, end) => {
    const c = await connectedPeer();
    end(c);
    await vi.advanceTimersByTimeAsync(10);
    expect(c.events).toEqual(expected);
    expect(c.peer.destroyed).toBe(true);
    expect(c.peer.connected).toBe(false);
    expect(c.pc.close).toHaveBeenCalledTimes(1);

    c.peer.destroy();
    await vi.advanceTimersByTimeAsync(2000);
    expect(c.events).toEqual(expected);
  });

  it('delivers text messages as bytes', async () => {
    const { peer, pc } = await connectedPeer();
    const received: string[] = [];
    peer.on('data', (data) =>
      received.push(typeof data === 'string' ? data : new TextDecoder().decode(data)),
    );
    pc.channel.onmessage?.({ data: '{"type":"ping"}' });
    pc.channel.onmessage?.({ data: '{"type":"pong"}' });
    await vi.advanceTimersByTimeAsync(10);
    expect(received).toEqual(['{"type":"ping"}', '{"type":"pong"}']);
  });
});
