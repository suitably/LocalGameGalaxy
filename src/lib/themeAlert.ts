import type { Components, Theme } from '@mui/material/styles';
import { darkTokens, lightTokens } from './themeTokens';

const neutral = ({ theme }: { theme: Theme }) => {
  const t = theme.palette.mode === 'light' ? lightTokens : darkTokens;
  return {
    backgroundColor: t.bg.raised,
    color: t.text.primary,
    '& .MuiAlert-icon': { color: t.text.secondary },
  };
};

/**
 * There is no info colour (DESIGN.md §2.2): info messages are `bg.raised` with `text.primary`.
 * `accent` stays reserved for focus, "you" and the current turn.
 */
export const alertOverrides: Components<Theme>['MuiAlert'] = {
  // `radius.md` like the toast (DESIGN.md §6); without it an alert takes the 20px of a card.
  styleOverrides: {
    root: ({ ownerState }) => (ownerState.square ? {} : { borderRadius: 12 }),
  },
  variants: [
    { props: { severity: 'info', variant: 'standard' }, style: neutral },
    { props: { severity: 'info', variant: 'outlined' }, style: neutral },
  ],
};
