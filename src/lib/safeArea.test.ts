import { describe, expect, it } from 'vitest';
import {
  SAFE_BOTTOM,
  SAFE_LEFT,
  SAFE_RIGHT,
  SAFE_TOP,
  safeBottom,
  safeBottomPlus,
  safeTop,
} from './safeArea';

describe('safeArea', () => {
  it('builds the canonical var() with env() fallback', () => {
    expect(SAFE_TOP).toBe('var(--safe-area-inset-top, env(safe-area-inset-top, 0px))');
    expect(SAFE_BOTTOM).toBe('var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))');
    expect(SAFE_LEFT).toContain('--safe-area-inset-left');
    expect(SAFE_RIGHT).toContain('--safe-area-inset-right');
  });

  it('safeTop / safeBottom wrap the inset in max()', () => {
    expect(safeTop(8)).toBe(`max(8px, ${SAFE_TOP})`);
    expect(safeBottom(12)).toBe(`max(12px, ${SAFE_BOTTOM})`);
    expect(safeBottom('1rem')).toBe(`max(1rem, ${SAFE_BOTTOM})`);
  });

  it('safeBottomPlus adds spacing on top of the inset', () => {
    expect(safeBottomPlus(16)).toBe(`calc(16px + ${SAFE_BOTTOM})`);
  });
});
