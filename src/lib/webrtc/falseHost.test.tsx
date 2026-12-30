// @vitest-environment happy-dom
/** Somebody poses as the host, or passes a phone's messages on to the right one (#2214). */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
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
  keepTurnRelayFresh: () => () => {},
}));

import { connectPhone, FakePeer, offer, openTrackerChannel } from './fakePeers';
import { storage, STORAGE_KEYS } from '../storage';
import { useWebRTCClient } from './useWebRTCClient';
import { WebRTCHostManager } from './WebRTCHostManager';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const TRACKERS = ['wss://tracker.example'];
const [ANN, EVE] = ['a'.repeat(64), 'e'.repeat(64)];
const annsCertificate = {} as RTCCertificate;

const Phone = () => {
  useWebRTCClient('PARTY', TRACKERS, {
    getIdentity: () => ({ name: 'Ann', hue: 3, deviceId: 'dev-ann' }),
    getCertificate: () => Promise.resolve({ certificate: annsCertificate, fingerprint: ANN }),
  });
  return null;
};

let phone: Root | undefined;
/** Ann's phone opens its page, reaches a host, and that host gets the returned `identify`. */
async function loadPhone() {
  act(() => phone?.unmount());
  phone = createRoot(document.createElement('div'));
  act(() => phone!.render(<Phone />));
  await act(() => vi.advanceTimersByTimeAsync(1000));
  act(() => openTrackerChannel().receive({ type: 'host_hello', partyId: 'PARTY' }));
  const dataPeer = FakePeer.created.at(-1)!;
  expect(dataPeer.opts).toMatchObject({ config: { certificates: [annsCertificate] } });
  act(() => dataPeer.open());
  return dataPeer.sentMessages().find((message) => message.type === 'identify');
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  storage.remove(STORAGE_KEYS.WEBRTC_KNOWN_DEVICES);
  FakePeer.created = [];
});
afterEach(() => {
  act(() => phone?.unmount());
  phone = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('what the false host was told does not make it that phone at the right one', async () => {
  const told = [await loadPhone(), await loadPhone()];

  const onPeerUpdated = vi.fn();
  const host = new WebRTCHostManager('PARTY', TRACKERS, { onPeerUpdated });
  await host.start();
  const deviceIdOf = () => onPeerUpdated.mock.lastCall?.[4];

  const ann = connectPhone(openTrackerChannel('ann'), 'c1', ANN);
  ann.receive(told[0]);
  expect(deviceIdOf()).toBe('dev-ann');

  connectPhone(openTrackerChannel('eve'), 'c2', EVE).receive(told[0]);
  expect(deviceIdOf()).toBeUndefined();
  expect(ann.destroyed).toBe(false);

  // Ann's phone reloads
  connectPhone(openTrackerChannel('ann-2'), 'c3', ANN).receive(told[1]);
  expect(deviceIdOf()).toBe('dev-ann');
  expect(ann.destroyed).toBe(true);
  host.stop();
});

describe('a phone that proves itself with its certificate (#2214)', () => {
  const proof = { secretHash: 'f'.repeat(64), certificate: ANN };
  const claim = { type: 'identify', name: 'Ann', deviceId: 'd1', connectionId: 'c1', ...proof };
  const onPeerUpdated = vi.fn();
  const lastDeviceId = () => onPeerUpdated.mock.lastCall?.[4];
  let host: WebRTCHostManager;

  beforeEach(async () => {
    host = new WebRTCHostManager('PARTY', TRACKERS, { onPeerUpdated });
    await host.start();
  });
  afterEach(() => host.stop());

  it('keeps its id after a reload', () => {
    const first = connectPhone(openTrackerChannel('tp-a'), 'c1', ANN);
    first.receive(claim);
    connectPhone(openTrackerChannel('tp-b'), 'c1', ANN).receive(claim);
    expect(lastDeviceId()).toBe('d1');
    expect(first.destroyed).toBe(true);
  });

  it('is not replaced by a false host that repeats all it was told', () => {
    const ann = connectPhone(openTrackerChannel('tp-a'), 'c1', ANN);
    ann.receive(claim);
    const channel = openTrackerChannel('tp-b');
    const eve = connectPhone(channel, 'c1', EVE);
    for (const way of [eve, channel]) {
      way.receive(claim);
      expect(lastDeviceId()).toBeUndefined();
    }
    // An offer in Ann's name: the browser never connects it, so nothing counts before that
    const forged = openTrackerChannel('tp-c');
    forged.receive(offer('c1', ANN));
    forged.receive(claim);
    expect(lastDeviceId()).toBeUndefined();
    expect(ann.destroyed).toBe(false);
  });

  it('is not handed over to another certificate by a later offer', () => {
    const channel = openTrackerChannel();
    const ann = connectPhone(channel, 'c1', ANN);
    ann.receive(claim);
    const later = offer('c1', EVE);
    channel.receive(later);
    channel.receive({ ...later, signal: { ...later.signal, type: 'pranswer' } });
    channel.receive({ ...later, signal: JSON.stringify(later.signal) });
    expect(ann.signalled).toEqual([offer('c1', ANN).signal]);
    channel.receive({ connectionId: 'c1', signal: { candidate: {} } });
    channel.receive(offer('c1', ANN));
    expect(ann.signalled).toHaveLength(3);
  });
});
