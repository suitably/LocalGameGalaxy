import { describe, expect, it } from 'vitest';
import { createTheme, getContrastRatio } from '@mui/material/styles';
import { toastSx } from './toastStyle';

describe.each(['light', 'dark'] as const)('toast in the %s scheme', (mode) => {
  const theme = createTheme({ palette: { mode } });

  it.each(['info', 'success', 'warning', 'error'] as const)(
    'keeps the %s icon and the text readable',
    (severity) => {
      const style = toastSx(severity)(theme);
      const icon = style['& .MuiAlert-icon'].color;
      expect(getContrastRatio(icon, style.bgcolor)).toBeGreaterThanOrEqual(3);
      expect(getContrastRatio(style.color, style.bgcolor)).toBeGreaterThanOrEqual(4.5);
    },
  );
});
