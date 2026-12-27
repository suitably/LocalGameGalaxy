import { getContrastRatio } from '@mui/material/styles';
import { piecePalette } from '../../../lib/themeTokens';

const LIGHT = '#FFFFFF';

/**
 * Ink or white, whichever reads better on a game's own button colour. Imported tables may use any
 * CSS colour; one MUI cannot parse (`red`, `var(…)`) keeps the white label.
 */
export function buttonLabelColor(fill: string): string {
  try {
    const ink = piecePalette.contrastText;
    return getContrastRatio(fill, ink) > getContrastRatio(fill, LIGHT) ? ink : LIGHT;
  } catch {
    return LIGHT;
  }
}
