// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const link = vi.hoisted(() => ({ isConnected: false, sendData: vi.fn(() => true) }));
vi.mock('../lib/webrtc', () => ({ useWebRTCClient: () => link }));

import { useTvAppPairing } from './useTvAppPairing';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const ROUTE = '/games/melodiq/tv?role=screen';

describe('useTvAppPairing', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    link.isConnected = false;
    link.sendData.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends the route again when the link dropped before the TV answered (#1461)', () => {
    const Pairing = () => useTvAppPairing('ABCDEF', ROUTE, () => {});
    const container = document.createElement('div');
    const root = createRoot(container);
    const show = (isConnected: boolean) => {
      link.isConnected = isConnected;
      act(() => root.render(<Pairing />));
    };

    show(false);
    expect(link.sendData).not.toHaveBeenCalled();
    show(true);
    show(true);
    expect(link.sendData).toHaveBeenCalledTimes(1);

    show(false);
    expect(container.textContent).toBe('connecting');
    show(true);
    expect(link.sendData).toHaveBeenCalledTimes(2);
    expect(link.sendData).toHaveBeenLastCalledWith({ type: 'tvpair.open', route: ROUTE });
    act(() => root.unmount());
  });
});
