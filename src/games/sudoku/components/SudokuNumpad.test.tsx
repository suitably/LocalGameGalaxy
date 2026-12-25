// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SudokuNumpad } from './SudokuNumpad';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

beforeEach(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterEach(() => (document.body.innerHTML = ''));

const press = (key: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  act(() => void document.body.dispatchEvent(event));
  return event;
};

describe('Sudoku physical keyboard', () => {
  it('keeps Ctrl+H, Ctrl+P and Ctrl+N and takes no hint behind a dialog; Ctrl+Z undoes', () => {
    const on = { num: vi.fn(), undo: vi.fn(), hint: vi.fn(), pencil: vi.fn() };
    const root = createRoot(document.body.appendChild(document.createElement('div')));
    act(() =>
      root.render(
        <SudokuNumpad
          onNumber={on.num}
          onErase={() => {}}
          onUndo={on.undo}
          onHint={on.hint}
          isPencilMode={false}
          onTogglePencil={on.pencil}
          remainingCounts={{}}
        />,
      ),
    );
    for (const key of ['h', 'p', 'n']) {
      expect(press(key, { ctrlKey: true }).defaultPrevented).toBe(false);
    }
    expect(on.hint).not.toHaveBeenCalled();
    expect(on.pencil).not.toHaveBeenCalled();
    press('z', { ctrlKey: true });
    expect(on.undo).toHaveBeenCalledTimes(1);

    const dialog = document.body.appendChild(document.createElement('dialog'));
    dialog.setAttribute('open', '');
    press('h');
    expect(on.hint).not.toHaveBeenCalled();
    dialog.remove();
    press('h');
    expect(on.hint).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
  });
});
