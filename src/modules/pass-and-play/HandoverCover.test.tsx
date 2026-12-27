/** Keyboard and focus while the cover hides the game (#1579). */
// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HandoverCover } from './HandoverCover';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

let root: Root;
beforeEach(() => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
});

const onReveal = vi.fn();
const onCancel = vi.fn();
const gameKeys = vi.fn();
const show = (cover: boolean, cancel?: () => void) =>
  act(async () =>
    root.render(
      <>
        <button id="roll">roll</button>
        {cover && (
          <HandoverCover player={{ id: 'b', name: 'Ben' }} onReveal={onReveal} onCancel={cancel} />
        )}
      </>,
    ),
  );
const cover = () => document.querySelector('[role="dialog"]')!;
const roll = () => document.getElementById('roll')!;
const press = (key: string) =>
  act(async () => {
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });

beforeEach(async () => {
  vi.clearAllMocks();
  window.addEventListener('keydown', gameKeys);
  await show(false);
  roll().focus();
});
afterEach(() => window.removeEventListener('keydown', gameKeys));

it('takes the focus to the reveal button and gives it back', async () => {
  await show(true);
  expect(document.activeElement?.textContent).toBe('common.passAndPlay.reveal');
  await show(false);
  expect(document.activeElement).toBe(roll());
});

it('does not let the focus out to the covered game', async () => {
  await show(true);
  await act(async () => roll().focus());
  expect(cover().contains(document.activeElement)).toBe(true);
});

it('keeps keys from the covered game', async () => {
  await show(true);
  await press('Enter');
  await press('Escape');
  expect(gameKeys).not.toHaveBeenCalled();
  expect(onReveal).not.toHaveBeenCalled();
});

it('Escape closes a cover that has a close button, without revealing', async () => {
  await show(true, onCancel);
  await press('Escape');
  expect(onCancel).toHaveBeenCalledOnce();
  expect(onReveal).not.toHaveBeenCalled();
});
