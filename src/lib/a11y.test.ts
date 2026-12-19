import { describe, expect, it, vi } from 'vitest';
import type { KeyboardEvent } from 'react';
import { clickableProps } from './a11y';

const key = (k: string, same = true) => {
  const el = {};
  const e = {
    key: k,
    target: el,
    currentTarget: same ? el : {},
    preventDefault: vi.fn(),
  };
  return e as unknown as KeyboardEvent<HTMLElement> & { preventDefault: ReturnType<typeof vi.fn> };
};

describe('clickableProps', () => {
  it('exposes button semantics and focusability', () => {
    const p = clickableProps(() => {});
    expect(p.role).toBe('button');
    expect(p.tabIndex).toBe(0);
  });

  it('activates on click, Enter and Space (preventing page scroll on Space)', () => {
    const fn = vi.fn();
    const p = clickableProps(fn);
    p.onClick({} as never);
    const enter = key('Enter');
    p.onKeyDown(enter);
    const space = key(' ');
    p.onKeyDown(space);
    expect(fn).toHaveBeenCalledTimes(3);
    expect(space.preventDefault).toHaveBeenCalled();
  });

  it('ignores other keys and keys from nested controls', () => {
    const fn = vi.fn();
    const p = clickableProps(fn);
    p.onKeyDown(key('a'));
    p.onKeyDown(key('Enter', false));
    expect(fn).not.toHaveBeenCalled();
  });
});
