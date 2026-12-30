/**
 * One option of a toggle group (DESIGN.md §6): the chosen one has the yellow fill, whatever `color`
 * the group passes. MUI's own tint of 8 % is invisible on paper (#2369).
 */
import type { Components, Theme } from '@mui/material/styles';
import { TOUCH_TARGET } from './touchTarget';
import { schemeTokens } from './themeScheme';
import { buttonSizes } from './themeTypeScale';

export const toggleButtonOverrides: Components<Theme>['MuiToggleButton'] = {
  styleOverrides: {
    root: ({ theme }) => {
      const { bg, primary, text } = schemeTokens(theme);
      return {
        minHeight: TOUCH_TARGET,
        borderRadius: 12,
        '&.Mui-selected, &.Mui-selected:hover': {
          backgroundColor: primary.main,
          color: primary.contrastText,
        },
        '&.Mui-selected.Mui-disabled': { backgroundColor: bg.raised, color: text.disabled },
      };
    },
    ...buttonSizes,
  },
};
