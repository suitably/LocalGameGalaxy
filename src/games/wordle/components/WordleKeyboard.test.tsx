// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WordleKeyboard } from './WordleKeyboard';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const onChar = vi.fn();
const onEnter = vi.fn();
let root: Root;

const press = (key: string, target: Element = document.body, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  act(() => void target.dispatchEvent(event));
  return event;
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() =>
    root.render(
      <WordleKeyboard onChar={onChar} onDelete={() => {}} onEnter={onEnter} keyStatuses={{}} />,
    ),
  );
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

describe('Word Guess physical keyboard', () => {
  it('types on the page and leaves browser shortcuts alone', () => {
    press('q');
    expect(onChar).toHaveBeenCalledWith('Q');
    expect(press('r', document.body, { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(onChar).toHaveBeenCalledTimes(1);
  });

  it('leaves Enter to a focused button and takes nothing behind a dialog', () => {
    const home = document.body.appendChild(document.createElement('button'));
    expect(press('Enter', home).defaultPrevented).toBe(false);
    const dialog = document.body.appendChild(document.createElement('dialog'));
    dialog.setAttribute('open', '');
    press('h');
    press('Enter');
    expect(onChar).not.toHaveBeenCalled();
    expect(onEnter).not.toHaveBeenCalled();
  });

  it('submits with Enter after a click on a screen key', () => {
    const q = document.querySelector<HTMLButtonElement>('button')!;
    q.focus();
    act(() => void q.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })));
    press('Enter', document.activeElement!);
    expect(onEnter).toHaveBeenCalledTimes(1);
  });
});
