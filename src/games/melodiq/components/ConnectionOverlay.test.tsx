// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { CONNECT_HINT_DELAY_MS, ConnectionOverlay } from './ConnectionOverlay';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const navigate = vi.fn();
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key.split('.').pop() }),
}));

describe('ConnectionOverlay', () => {
  it('announces the status and offers a retry once it takes long', () => {
    vi.useFakeTimers();
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => root.render(<ConnectionOverlay status="connecting" />));
    expect(container.querySelector('[role="status"]')?.textContent).toBe('client_connecting');
    act(() => container.querySelector('button')?.click());
    expect(navigate).toHaveBeenCalledWith('/');
    act(() => void vi.advanceTimersByTime(CONNECT_HINT_DELAY_MS));
    expect(container.querySelector('button')?.textContent).toBe('retry_connection');
    act(() => root.unmount());
    vi.useRealTimers();
  });

  it('offers the retry at once when the search could not start (#2454)', () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => root.render(<ConnectionOverlay status="failed" />));
    expect(container.querySelector('[role="status"]')?.textContent).toBe('client_connect_failed');
    expect(container.querySelector('[role="progressbar"]')).toBeNull();
    expect(container.querySelector('button')?.textContent).toBe('retry_connection');
    act(() => root.unmount());
  });
});
