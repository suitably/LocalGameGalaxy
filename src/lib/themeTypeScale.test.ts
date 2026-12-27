import { describe, expect, it } from 'vitest';
import { baseTheme } from './theme';

describe('component text sizes (DESIGN.md §3.2)', () => {
  it('keeps buttons and chips on the type scale', () => {
    expect(baseTheme.components?.MuiButton?.styleOverrides).toMatchObject({
      sizeSmall: { fontSize: '0.875rem' },
      sizeLarge: { fontSize: '1rem' },
    });
    expect(baseTheme.components?.MuiChip?.styleOverrides).toMatchObject({
      root: { fontSize: '0.875rem' },
      sizeSmall: { fontSize: '0.75rem' },
    });
  });
});
