// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { isGameKey, isPageKey, keepFocusOff } from './keyboard';

const press = (key: string, target: Element = document.body, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};
const add = (html: string) => {
  document.body.innerHTML = html;
  return document.body.firstElementChild!;
};
afterEach(() => (document.body.innerHTML = ''));

describe('page-wide shortcuts', () => {
  it('take letters and Enter on the page', () => {
    expect(isGameKey(press('a'))).toBe(true);
    expect(isGameKey(press('Enter'))).toBe(true);
  });

  it('leave Ctrl, Cmd and Alt combinations to the browser', () => {
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect(isGameKey(press('r', document.body, init))).toBe(false);
    }
    expect(isPageKey(press('z', document.body, { ctrlKey: true }))).toBe(true);
  });

  it('leave Enter and Space to a focused button or link, but not other keys', () => {
    const button = add('<button>Home</button>');
    expect(isGameKey(press('Enter', button))).toBe(false);
    expect(isGameKey(press(' ', add('<a href="#x">x</a>')))).toBe(false);
    expect(isGameKey(press('h', button))).toBe(true);
  });

  it('do nothing in a field or behind an open dialog', () => {
    expect(isPageKey(press('a', add('<input />')))).toBe(false);
    add('<div class="MuiModal-root"></div>');
    expect(isGameKey(press('a'))).toBe(false);
    expect(isPageKey(press('z', document.body, { ctrlKey: true }))).toBe(false);
  });

  it('take a key again after a click on a screen key', () => {
    const button = add('<button>Q</button>') as HTMLButtonElement;
    button.focus();
    keepFocusOff({ preventDefault: () => {} });
    expect(document.activeElement).not.toBe(button);
  });
});
