// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { setHelperServer } from '../../../lib/companion/companionSettings';
import { remoteSeparationApi } from '../../../lib/companion/remoteSeparationApi';
import { RemoteSeparationEntry } from './RemoteSeparationEntry';

vi.mock('react-i18next', () => {
  const t = (key: string) => key.replace('melodiq.remote_separation.', '');
  return { useTranslation: () => ({ t }) };
});
vi.mock('../../../lib/companion/remoteSeparationApi', () => ({
  remoteSeparationApi: { hosts: vi.fn(), tasks: vi.fn(), start: vi.fn(), cancel: vi.fn() },
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => vi.useRealTimers());

it('says that the stems arrived instead of offering the song again', async () => {
  vi.useFakeTimers();
  setHelperServer('http://server:3000', 'token');
  const task = {
    songId: 's1',
    hostName: 'Computer',
    state: 'running' as const,
    unreachable: false,
    progress: 40,
    bytesDone: 0,
    bytesTotal: 0,
    error: null,
  };
  vi.mocked(remoteSeparationApi.hosts).mockResolvedValue([
    { hostId: 'h1', name: 'Computer', available: true, reason: null },
  ]);
  vi.mocked(remoteSeparationApi.tasks).mockResolvedValueOnce([task]);
  vi.mocked(remoteSeparationApi.tasks).mockResolvedValue([{ ...task, state: 'done' }]);
  const onDone = vi.fn();
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => root.render(<RemoteSeparationEntry songId="s1" onDone={onDone} />));
  expect(container.textContent).toContain('state.running (40%)');

  await act(async () => vi.advanceTimersByTimeAsync(3000));
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(container.textContent).toContain('state.done');
  expect(container.textContent).not.toContain('desc');
  act(() => root.unmount());
});
