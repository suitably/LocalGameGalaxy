// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueueClearButton } from './QueueClearButton';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('../../../hooks/useBreakpoint', () => ({ useIsPhone: () => false }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key.split('.').pop() }),
}));

afterEach(() => {
  document.body.innerHTML = '';
});

const buttons = () => [...document.querySelectorAll('button')];

describe('QueueClearButton', () => {
  it('clears only after the question is confirmed', () => {
    const onConfirm = vi.fn();
    const root = createRoot(document.body.appendChild(document.createElement('div')));
    act(() => root.render(<QueueClearButton count={3} onConfirm={onConfirm} label="wipe" />));
    act(() => buttons()[0].click());
    expect(onConfirm).not.toHaveBeenCalled();
    act(() => buttons().at(-1)?.click());
    expect(onConfirm).toHaveBeenCalledOnce();
    act(() => root.unmount());
  });
});
