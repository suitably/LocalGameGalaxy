import { describe, expect, it } from 'vitest';
import { nextFocusIndex } from './dpadFocus';

describe('nextFocusIndex', () => {
  it('moves along the row and stops at both ends', () => {
    expect(nextFocusIndex(0, 2, 'ArrowRight')).toBe(1);
    expect(nextFocusIndex(1, 2, 'ArrowDown')).toBe(1);
    expect(nextFocusIndex(1, 2, 'ArrowLeft')).toBe(0);
    expect(nextFocusIndex(0, 2, 'ArrowUp')).toBe(0);
  });

  it('focuses the first control when none has the focus', () => {
    expect(nextFocusIndex(-1, 2, 'ArrowLeft')).toBe(0);
  });

  it('ignores other keys and empty rows', () => {
    expect(nextFocusIndex(0, 2, 'Enter')).toBeNull();
    expect(nextFocusIndex(0, 0, 'ArrowRight')).toBeNull();
  });
});
