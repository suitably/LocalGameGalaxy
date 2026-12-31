// @vitest-environment happy-dom
/** What a German phone reads while it has no host (#2454): never the code's or the browser's text. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@thaunknown/simple-peer/lite.js', async () => ({
  default: (await import('../../lib/webrtc/fakePeers')).FakePeer,
}));
vi.mock('bittorrent-tracker', async () => ({
  default: (await import('../../lib/webrtc/fakePeers')).FakeTracker,
}));
vi.mock('../../lib/webrtc/iceServers', () => ({
  getIceServers: () => [],
  awaitTurnRelay: () => Promise.resolve(),
}));
vi.mock('../../lib/webrtc/partyCertificate', () => ({
  partyCertificate: () => Promise.resolve(undefined),
}));
vi.mock('react-i18next', async () => {
  const { localeT } = await import('../../lib/testing/localeT');
  return {
    useTranslation: () => ({ t: localeT('de') }),
    initReactI18next: { type: '3rdParty', init: () => {} },
  };
});

import { MemoryRouter } from 'react-router-dom';
import { RECONNECT_DELAY_MS } from '../../lib/webrtc/clientCandidatePeer';
import { FakePeer, FakeTracker } from '../../lib/webrtc/fakePeers';
import { PhoneClientEngine } from './PhoneClientEngine';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const CONNECTING = 'Verbinde mit dem Host …';
const RECONNECTING = 'Verbindung zum Host verloren, verbinde neu …';
/** No party room code, so the phone goes straight to the tracker. */
const PARTY = 'old-code';

const container = document.createElement('div');
const heading = () => container.querySelector('h2')?.textContent;
let root: ReturnType<typeof createRoot>;

async function connectToHost() {
  const trackerPeer = Object.assign(new FakePeer(), { id: 'tp-1', connected: true });
  act(() => {
    FakeTracker.last!.emit('peer', trackerPeer);
    trackerPeer.receive({ type: 'host_hello', partyId: PARTY });
  });
  const dataPeer = FakePeer.created.at(-1)!;
  act(() => dataPeer.open());
  return dataPeer;
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  window.history.replaceState(null, '', `/games/melodiq?role=client&party=${PARTY}`);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter>
        <PhoneClientEngine>
          <p>songs</p>
        </PhoneClientEngine>
      </MemoryRouter>,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('says in German that it connects, also after a tracker error', async () => {
  expect(heading()).toBe(CONNECTING);
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(heading()).toBe(CONNECTING);

  act(() => FakeTracker.last!.emit('error', new Error('tracker offline')));
  expect(heading()).toBe(CONNECTING);
  expect(console.warn).toHaveBeenCalledWith(expect.any(String), expect.any(Error));
});

it.each([
  ['the browser reports an error', new Error('Ice connection failed.')],
  ['the host leaves', null],
])('says that it reconnects after a lost connection: %s', async (_case, error) => {
  await act(() => vi.advanceTimersByTimeAsync(1000));
  const dataPeer = await connectToHost();
  expect(heading()).toBeUndefined();

  act(() => {
    if (error) dataPeer.emit('error', error);
    dataPeer.emit('close');
  });
  expect(heading()).toBe(RECONNECTING);
  expect(container.textContent).not.toContain('Ice connection');

  // The new search is still the way back to the same host
  await act(() => vi.advanceTimersByTimeAsync(RECONNECT_DELAY_MS));
  expect(heading()).toBe(RECONNECTING);
});
