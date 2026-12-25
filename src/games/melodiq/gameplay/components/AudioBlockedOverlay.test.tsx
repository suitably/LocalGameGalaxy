// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { AudioBlockedOverlay } from './AudioBlockedOverlay';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

it('takes the focus, so the OK key of a TV remote starts the audio (#1465)', () => {
  const onUnblock = vi.fn();
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  act(() => root.render(<AudioBlockedOverlay onUnblock={onUnblock} />));

  const overlay = container.querySelector<HTMLElement>('[role="button"]')!;
  expect(document.activeElement).toBe(overlay);
  act(() => {
    overlay.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  expect(onUnblock).toHaveBeenCalledTimes(1);
  act(() => overlay.click());
  expect(onUnblock).toHaveBeenCalledTimes(2);

  act(() => root.unmount());
  container.remove();
});
