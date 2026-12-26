import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The browser side only: `@thaunknown/simple-peer` itself is the real package. */
vi.mock('webrtc-polyfill', async () => (await import('./fakeRtc')).fakeWebrtcPolyfill);
vi.mock('./iceServers', () => ({ getIceServers: () => [] }));

import Peer from '@thaunknown/simple-peer/lite.js';
import { startCandidatePeer, type CandidateHost } from './clientCandidatePeer';
import { probeTrackerPeer } from './clientDiscovery';
import { FakePeerConnection } from './fakeRtc';
import { attachTrackerChannel } from './hostTrackerChannel';
import { RtcPeer } from './rtcPeer';
import type { TrackerPeer } from './trackerTypes';

/** A connected signaling channel, and the browser connection under it. */
async function trackerChannel() {
  const trackerPeer = new Peer({ initiator: true }) as TrackerPeer;
  const pc = FakePeerConnection.last;
  pc.open();
  await vi.advanceTimersByTimeAsync(10);
  expect(trackerPeer.connected).toBe(true);
  return { trackerPeer, pc };
}

const probe = (trackerPeer: TrackerPeer) =>
  probeTrackerPeer(trackerPeer, 'tp', {
    partyId: 'p',
    getIdentity: () => undefined,
    onHostFound: () => {},
  });

/** The other side goes away: the cleanup hangs on the `close` of a tracker peer (#2174). */
describe('a tracker peer whose other side goes away', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const ends: [string, (pc: FakePeerConnection) => void][] = [
    ['its page is closed', (pc) => pc.abort()],
    ['the channel closes', (pc) => pc.channel.onclose?.()],
    ['the network is lost', (pc) => pc.ice('failed')],
  ];

  it.each(ends)('host: drops the data peer that still connects when %s', async (_name, end) => {
    const { trackerPeer, pc } = await trackerChannel();
    attachTrackerChannel(trackerPeer, {
      partyId: 'p',
      handleCustomMessage: () => false,
      onIdentify: () => {},
      onSignal: () => {},
    });
    const dataPeer = new RtcPeer({ initiator: false });
    trackerPeer._audioPeerInstance = dataPeer;
    trackerPeer._currentConnectionId = 'c1';

    end(pc);
    await vi.advanceTimersByTimeAsync(20);
    expect(dataPeer.destroyed).toBe(true);
    expect(trackerPeer._audioPeerInstance).toBeUndefined();
    expect(trackerPeer._currentConnectionId).toBeUndefined();
  });

  it.each(ends)('phone: goes on with the next tracker peer at once when %s', async (_name, end) => {
    const { trackerPeer, pc } = await trackerChannel();
    const host: CandidateHost = {
      isConnected: () => false,
      activePeer: () => null,
      candidates: new Set(),
      onAppMessage: vi.fn(),
      onWon: vi.fn(),
      onLost: vi.fn(),
      onEnded: vi.fn(),
    };
    probe(trackerPeer);
    startCandidatePeer(trackerPeer, 'tp', host);
    const [candidate] = host.candidates;

    end(pc);
    await vi.advanceTimersByTimeAsync(20);
    expect(candidate.destroyed).toBe(true);
    expect(host.candidates.size).toBe(0);
    expect(vi.mocked(host.onEnded).mock.calls).toEqual([['tp']]);
  });
});
