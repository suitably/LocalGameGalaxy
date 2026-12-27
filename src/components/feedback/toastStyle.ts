import type { Theme } from '@mui/material/styles';
import type { AlertColor } from '@mui/material';
import { darkTokens, lightTokens } from '../../lib/themeTokens';

/**
 * The toast of DESIGN.md §6: a neutral raised surface (ink on paper, the inverse) with only the
 * icon in the status colour. The surface is dark in both schemes, so text and icon always take the
 * dark tokens. There is no info colour (§2.2).
 */
const iconColor: Record<AlertColor, string> = {
  info: darkTokens.text.secondary,
  success: darkTokens.success,
  warning: darkTokens.warning,
  error: darkTokens.error,
};

export const toastSx = (severity: AlertColor) => (theme: Theme) => {
  const light = theme.palette.mode === 'light';
  return {
    width: '100%',
    bgcolor: light ? lightTokens.text.primary : darkTokens.bg.raised,
    color: darkTokens.text.primary,
    borderRadius: 3,
    boxShadow: light ? lightTokens.overlayShadow : darkTokens.overlayShadow,
    '& .MuiAlert-icon': { color: iconColor[severity] },
  };
};
