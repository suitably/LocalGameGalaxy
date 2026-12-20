import type { Theme } from '@mui/material/styles';
import { SAFE_BOTTOM, SAFE_LEFT, SAFE_RIGHT, SAFE_TOP } from './safeArea';

/** MUI Snackbar default edge offsets: 8px on phones, 24px from `sm` up. */
const OFFSET_XS = 8;
const OFFSET_SM = 24;

const edge = (theme: Theme, prop: 'top' | 'bottom' | 'left' | 'right', inset: string) => ({
  [prop]: `calc(${OFFSET_XS}px + ${inset})`,
  [theme.breakpoints.up('sm')]: { [prop]: `calc(${OFFSET_SM}px + ${inset})` },
});

/**
 * Theme rule for `MuiSnackbar.styleOverrides`: every snackbar keeps its default offset plus the
 * system-bar inset on the edges it is anchored to (Android edge-to-edge).
 */
export const snackbarSafeAreaOverrides = {
  anchorOriginTopCenter: ({ theme }: { theme: Theme }) => edge(theme, 'top', SAFE_TOP),
  anchorOriginTopLeft: ({ theme }: { theme: Theme }) => ({
    ...edge(theme, 'top', SAFE_TOP),
    ...edge(theme, 'left', SAFE_LEFT),
  }),
  anchorOriginTopRight: ({ theme }: { theme: Theme }) => ({
    ...edge(theme, 'top', SAFE_TOP),
    ...edge(theme, 'right', SAFE_RIGHT),
  }),
  anchorOriginBottomCenter: ({ theme }: { theme: Theme }) => edge(theme, 'bottom', SAFE_BOTTOM),
  anchorOriginBottomLeft: ({ theme }: { theme: Theme }) => ({
    ...edge(theme, 'bottom', SAFE_BOTTOM),
    ...edge(theme, 'left', SAFE_LEFT),
  }),
  anchorOriginBottomRight: ({ theme }: { theme: Theme }) => ({
    ...edge(theme, 'bottom', SAFE_BOTTOM),
    ...edge(theme, 'right', SAFE_RIGHT),
  }),
};
