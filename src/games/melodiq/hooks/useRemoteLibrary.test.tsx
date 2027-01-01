// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RemoteLibraryStatus } from '../../../lib/companion/remoteLibraryApi';
import { REMOTE_POLL_MS, useRemoteLibrary } from './useRemoteLibrary';
import { useEndWhenDeviceAway } from './useEndWhenDeviceAway';

const { status, notify } = vi.hoisted(() => ({ status: vi.fn(), notify: vi.fn() }));
vi.mock('../../../lib/companion/remoteLibraryApi', () => ({ remoteLibraryApi: { status } }));
vi.mock('../../../hooks/notifyContextCore', () => ({ useNotify: () => notify }));
vi.mock('react-i18next', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }) };
});

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const answer = (state: 'online' | 'away', revision: number): RemoteLibraryStatus => ({
  revision,
  devices: [{ hostId: 'pc', name: 'PC', state, reason: state === 'away' ? 'unreachable' : null }],
  download: null,
});

describe('useRemoteLibrary', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    status.mockReset();
    notify.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it('says once that a device is gone, reads the list again and ends its running song', async () => {
    status.mockResolvedValueOnce(answer('online', 1)).mockResolvedValue(answer('away', 2));
    const reload = vi.fn();
    const end = vi.fn();
    function Probe() {
      useRemoteLibrary(true, reload);
      useEndWhenDeviceAway({ hostId: 'pc', name: 'PC' }, end);
      return null;
    }
    const root = createRoot(document.createElement('div'));
    act(() => root.render(<Probe />));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(end).not.toHaveBeenCalled();

    await act(() => vi.advanceTimersByTimeAsync(REMOTE_POLL_MS));
    await act(() => vi.advanceTimersByTimeAsync(REMOTE_POLL_MS));
    expect(reload).toHaveBeenCalledTimes(2);
    expect(end).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls.map(([message]) => message)).toEqual([
      'melodiq.remote_library.away',
      'melodiq.remote_library.song_ended',
    ]);
    act(() => root.unmount());
  });
});
