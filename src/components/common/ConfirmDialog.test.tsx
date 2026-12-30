/** Which button a question focuses, and that a held key does not answer it (#2203). */
// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ConfirmDialog, type ConfirmDialogProps } from './ConfirmDialog';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

let root: Root;
beforeEach(() => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
});

const ask = (confirmColor?: ConfirmDialogProps['confirmColor']) =>
  act(async () =>
    root.render(
      <ConfirmDialog
        open
        message="Sure?"
        confirmColor={confirmColor}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    ),
  );
const focused = () => document.activeElement?.textContent;

/** Whether the browser would still turn this key press into a click on the focused button. */
const clicks = (init: KeyboardEventInit) =>
  document.activeElement!.dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
  );

it('focuses Cancel when the answer deletes something', async () => {
  await ask('error');
  expect(focused()).toBe('common.cancel');
});

it.each([undefined, 'primary', 'warning'] as const)(
  'focuses the confirm button for %s',
  async (color) => {
    await ask(color);
    expect(focused()).toBe('common.confirm');
  },
);

it.each(['error', 'warning', 'primary'] as const)(
  'does not take the repeat of a held Enter as the answer (%s)',
  async (color) => {
    await ask(color);
    expect(clicks({ key: 'Enter', repeat: true })).toBe(false);
    expect(clicks({ key: 'Enter' })).toBe(true);
    expect(clicks({ key: 'Tab', repeat: true })).toBe(true);
  },
);
