// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebRTCHostProvider } from './WebRTCHostContext';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('WebRTCHostProvider suspended (#1241)', () => {
  it('stops the manager while suspended and starts a new one afterwards', () => {
    vi.useFakeTimers();
    // The provider asks the companion server for its tracker settings; there is none here
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('{}')));
    const stop = vi.fn();
    const createManager = vi.fn(
      () =>
        ({
          start: () => Promise.resolve(),
          stop,
          on: () => {},
          off: () => {},
          broadcast: () => {},
          getConnectedPeers: () => [],
          sendToPeer: () => {},
        }) as never,
    );
    const view = (suspended: boolean) => (
      <WebRTCHostProvider createManager={createManager} fixedPartyId="ABCD" suspended={suspended}>
        x
      </WebRTCHostProvider>
    );
    const root = createRoot(document.createElement('div'));
    const rerender = (suspended: boolean) => act(() => root.render(view(suspended)));
    rerender(false);
    act(() => void vi.advanceTimersByTime(600));
    expect(createManager).toHaveBeenCalledTimes(1);

    rerender(true);
    act(() => void vi.advanceTimersByTime(600));
    expect(stop).toHaveBeenCalled();
    expect(createManager).toHaveBeenCalledTimes(1);

    rerender(false);
    act(() => void vi.advanceTimersByTime(600));
    expect(createManager).toHaveBeenCalledTimes(2);
    act(() => root.unmount());
  });
});
