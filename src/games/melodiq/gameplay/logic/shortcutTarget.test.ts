import { describe, expect, it } from 'vitest';
import { isControlTarget } from './shortcutTarget';

const target = (inside: string) =>
  ({
    closest: (selector: string) => (selector.split(', ').includes(inside) ? {} : null),
  }) as unknown as EventTarget;

describe('isControlTarget', () => {
  it.each([
    'header',
    '[role="dialog"]',
    '[role="menu"]',
    '[role="listbox"]',
    '[role="presentation"]',
  ])('leaves keys in %s', (inside) => {
    expect(isControlTarget(target(inside))).toBe(true);
  });

  it('takes keys from the stage, the page and the window', () => {
    // The library's tabs lie behind the stage and may still hold the focus
    expect(isControlTarget(target('[role="tablist"]'))).toBe(false);
    expect(isControlTarget(target('main'))).toBe(false);
    expect(isControlTarget(new EventTarget())).toBe(false);
    expect(isControlTarget(null)).toBe(false);
  });
});
