// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANNOUNCE_TIMEOUT_MS, useTvPairingReceiver } from './useTvPairingReceiver';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let announced: () => void = () => {};
vi.mock('../../lib/webrtc', () => ({
  WebRTCHostManager: class {
    constructor(_id: string, _urls: string[], callbacks: { onAnnounced: () => void }) {
      announced = callbacks.onAnnounced;
    }
    start = async () => {};
    stop = () => {};
  },
}));

function Probe() {
  return <>{String(useTvPairingReceiver(() => {}).unreachable)}</>;
}
const container = document.createElement('div');
const unreachable = () => container.textContent === 'true';

let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  root = createRoot(container);
  act(() => root.render(<Probe />));
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('useTvPairingReceiver reachability', () => {
  it('reports unreachable after the deadline until a tracker answers', () => {
    expect(unreachable()).toBe(false);
    act(() => void vi.advanceTimersByTime(ANNOUNCE_TIMEOUT_MS));
    expect(unreachable()).toBe(true);
    act(() => announced());
    expect(unreachable()).toBe(false);
  });

  it('follows the network and waits again once it is back', () => {
    act(() => void window.dispatchEvent(new Event('offline')));
    expect(unreachable()).toBe(true);
    act(() => void window.dispatchEvent(new Event('online')));
    expect(unreachable()).toBe(false);
  });
});
