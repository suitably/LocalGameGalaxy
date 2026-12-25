import { describe, expect, it } from 'vitest';
import { getContrastRatio } from '@mui/material/styles';
import { appTheme } from './theme';
import { darkTokens } from './themeTokens';

describe('info alerts', () => {
  it('are neutral, not accent coloured (DESIGN.md §2.2)', () => {
    const variant = appTheme.components?.MuiAlert?.variants?.find(
      (v) => (v.props as { variant?: string }).variant === 'standard',
    );
    const style = (variant?.style as (p: { theme: typeof appTheme }) => Record<string, string>)({
      theme: appTheme,
    });
    expect(style.backgroundColor).toBe(darkTokens.bg.raised);
    expect(style.color).toBe(darkTokens.text.primary);
    expect(getContrastRatio(style.color, style.backgroundColor)).toBeGreaterThanOrEqual(4.5);
  });
});
