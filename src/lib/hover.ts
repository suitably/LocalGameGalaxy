import type { Theme } from '@mui/material/styles';

/** Values of an `sx` / style-override entry; theme callbacks get their parameter typed. */
type Styles = Record<string, string | number | ((theme: Theme) => string) | object | undefined>;

/**
 * Hover styles that do not stick after a tap [ID: LIB-HOVER]
 *
 * Touch browsers keep `:hover` on the last tapped element, so a custom `'&:hover'` stays until the
 * next tap elsewhere. Spread `onHover(...)` into `sx` (or a theme override) instead.
 *
 * `resting` is for MUI controls with their own touch hover rule (`IconButton`, `ListItemButton`,
 * `ToggleButton`, clickable `Chip`, the shadow of a `Button`): that rule beats a custom base style
 * after a tap, so repeat the base values there. See docs/tech/styling.md.
 */
export function onHover<H extends Styles, R extends Styles>(hover: H, resting?: R, suffix = '') {
  const selector = `&:hover${suffix}`;
  return {
    '@media (hover: hover)': { [selector]: hover },
    ...(resting !== undefined && { '@media (hover: none)': { [selector]: resting } }),
  };
}
