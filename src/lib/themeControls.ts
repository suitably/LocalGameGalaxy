/**
 * Buttons and form controls of the theme (DESIGN.md §4, §6). Yellow is unreadable on paper, so
 * every primary-coloured text, outline and thin part takes `primary.text` (§2.2).
 */
import type { Components, Theme } from '@mui/material/styles';
import { TOUCH_TARGET } from './touchTarget';
import { onHover } from './hover';
import { raisedButton } from './raisedButton';
import { buttonSizes } from './themeTypeScale';
import { primaryText, schemeTokens } from './themeScheme';

const PRIMARY = { color: 'primary' } as const;

const textColor = ({ theme }: { theme: Theme }) => ({ color: primaryText(theme) });

const checkedColor = ({ theme }: { theme: Theme }) => ({
  '&.Mui-checked, &.MuiCheckbox-indeterminate': { color: primaryText(theme) },
});

const focusedLabel = ({ theme }: { theme: Theme }) => ({
  '&.Mui-focused:not(.Mui-error)': { color: primaryText(theme) },
});

/** DESIGN.md §6, secondary button: `bg.raised` fill, 1px `border.subtle`, hover `border.strong`. */
const secondaryFill = ({ theme }: { theme: Theme }) => {
  const { bg } = schemeTokens(theme);
  return { backgroundColor: bg.raised, ...onHover({ backgroundColor: bg.raised }) };
};

const sliderSizing = {
  paddingTop: 22,
  paddingBottom: 22,
  boxSizing: 'border-box',
  minHeight: TOUCH_TARGET,
} as const;

export const controlOverrides: Components<Theme> = {
  MuiButton: {
    defaultProps: { disableElevation: true },
    styleOverrides: {
      root: { borderRadius: 12, minHeight: TOUCH_TARGET },
      ...buttonSizes,
      containedPrimary: ({ theme }) => raisedButton(schemeTokens(theme).primary),
      textPrimary: textColor,
      outlined: ({ theme }) => {
        const t = schemeTokens(theme);
        return { borderColor: t.border.subtle, ...onHover({ borderColor: t.border.strong }) };
      },
    },
    // Only these two: `color="inherit"` buttons sit on coloured surfaces and stay transparent.
    variants: [
      {
        props: { variant: 'outlined', color: 'primary' },
        style: ({ theme }) => ({
          ...secondaryFill({ theme }),
          color: schemeTokens(theme).text.primary,
        }),
      },
      // Destructive: the secondary style with `error` text.
      { props: { variant: 'outlined', color: 'error' }, style: secondaryFill },
    ],
  },
  // Touch targets (DESIGN.md §4, #510): >= 48px for every interactive control.
  MuiIconButton: {
    styleOverrides: { root: { minWidth: TOUCH_TARGET, minHeight: TOUCH_TARGET } },
    variants: [{ props: PRIMARY, style: textColor }],
  },
  MuiCheckbox: {
    styleOverrides: { root: { padding: 12 }, sizeSmall: { padding: 14 } },
    variants: [{ props: PRIMARY, style: checkedColor }],
  },
  MuiRadio: {
    styleOverrides: { root: { padding: 12 }, sizeSmall: { padding: 14 } },
    variants: [{ props: PRIMARY, style: checkedColor }],
  },
  MuiSlider: {
    styleOverrides: { root: sliderSizing, sizeSmall: sliderSizing },
    variants: [{ props: PRIMARY, style: textColor }],
  },
  MuiSwitch: {
    styleOverrides: {
      // The 38px thumb track stays; an invisible overlay extends the hit area to 48px.
      switchBase: {
        '&::after': {
          content: '""',
          position: 'absolute',
          top: '50%',
          left: '50%',
          width: TOUCH_TARGET,
          height: TOUCH_TARGET,
          transform: 'translate(-50%, -50%)',
        },
      },
    },
    variants: [
      {
        props: PRIMARY,
        style: ({ theme }) => ({
          '& .MuiSwitch-switchBase.Mui-checked': { color: primaryText(theme) },
          '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': {
            backgroundColor: primaryText(theme),
          },
        }),
      },
    ],
  },
  MuiFormLabel: { variants: [{ props: PRIMARY, style: focusedLabel }] },
  MuiInputLabel: { variants: [{ props: PRIMARY, style: focusedLabel }] },
  // Explains a field, so it is not as heavy as a label in `caption` (DESIGN.md §6).
  MuiFormHelperText: { styleOverrides: { root: { fontWeight: 400, letterSpacing: 'normal' } } },
  MuiInput: {
    variants: [
      {
        props: PRIMARY,
        style: ({ theme }) => ({ '&::after': { borderBottomColor: primaryText(theme) } }),
      },
    ],
  },
  // DESIGN.md §6, input / select: `bg.raised` fill, 1px `border.strong`, `radius.sm`, 48px high.
  MuiOutlinedInput: {
    styleOverrides: {
      root: ({ theme }) => ({ borderRadius: 8, backgroundColor: schemeTokens(theme).bg.raised }),
      input: { '&:not(textarea)': { boxSizing: 'border-box', minHeight: TOUCH_TARGET } },
      notchedOutline: ({ theme }) => ({ borderColor: schemeTokens(theme).border.strong }),
    },
    variants: [
      {
        props: PRIMARY,
        style: ({ theme }) => ({
          '&.Mui-focused:not(.Mui-error) .MuiOutlinedInput-notchedOutline': {
            borderColor: primaryText(theme),
          },
        }),
      },
    ],
  },
  MuiCircularProgress: { variants: [{ props: PRIMARY, style: textColor }] },
  MuiLinearProgress: {
    variants: [
      {
        props: PRIMARY,
        style: ({ theme }) => ({
          '& .MuiLinearProgress-bar': { backgroundColor: primaryText(theme) },
        }),
      },
    ],
  },
};
