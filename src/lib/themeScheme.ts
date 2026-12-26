import type { Theme } from '@mui/material/styles';
import { darkTokens, lightTokens, type SchemeTokens } from './themeTokens';

/** Tokens of the scheme a theme is currently rendering (DESIGN.md §2, §9). */
export const schemeTokens = (theme: Pick<Theme, 'palette'>): SchemeTokens =>
  theme.palette.mode === 'light' ? lightTokens : darkTokens;

/** Colour for primary-coloured text and thin parts; `primary.main` stays the fill colour. */
export const primaryText = (theme: Pick<Theme, 'palette'>): string =>
  theme.palette.primary.text ?? theme.palette.primary.main;
