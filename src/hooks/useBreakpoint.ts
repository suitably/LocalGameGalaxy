/**
 * Shared viewport-breakpoint hooks. Use these instead of calling MUI `useMediaQuery` directly
 * (`check:architecture` ratchets raw calls, `scripts/media-query-baselines.json`).
 *
 * Breakpoints are the MUI defaults (`src/lib/theme.ts` does not override them), matching the
 * phone / tablet / desktop split of DESIGN.md §3 and docs/tech/styling.md §3:
 * `sm` = 600px, `md` = 900px.
 *
 * The hooks keep MUI's default `noSsr: false`: the first render returns `false` and the real
 * value follows in an effect. This is what every call site did before; the app is client-only,
 * so nothing is server-rendered.
 */
import { useMediaQuery } from '@mui/material';
import type { Theme } from '@mui/material/styles';

/** Phone layout: viewport narrower than 600px (`theme.breakpoints.down('sm')`). */
export const useIsPhone = (): boolean =>
  useMediaQuery((theme: Theme) => theme.breakpoints.down('sm'));

/** Desktop layout: viewport at least 900px wide (`theme.breakpoints.up('md')`). */
export const useIsDesktop = (): boolean =>
  useMediaQuery((theme: Theme) => theme.breakpoints.up('md'));

/**
 * Phone held sideways: wider than tall and at most 500px high. Games use it to put the board
 * and its controls side by side instead of stacking them below the fold.
 */
export const useIsShortLandscape = (): boolean =>
  useMediaQuery('(orientation: landscape) and (max-height: 500px)');

/** Where a game with one square board puts its controls, see `useBoardLayout`. */
export type BoardLayout = 'stacked' | 'beside' | 'sideways';

/**
 * Layout of a game with one square board and its controls. `sideways`: a phone held sideways
 * (`useIsShortLandscape`), side by side in little room. `beside`: side by side in a window that is
 * wide enough for both but too low to stack them, such as on a laptop. `stacked`: everything else.
 */
export const useBoardLayout = (): BoardLayout => {
  const sideways = useIsShortLandscape();
  const lowWindow = useMediaQuery(
    '(orientation: landscape) and (min-width: 720px) and (max-height: 900px)',
  );
  if (sideways) return 'sideways';
  return lowWindow ? 'beside' : 'stacked';
};

/** The main pointer is a finger (phone, tablet): there is usually no keyboard to name keys of. */
export const useIsTouchDevice = (): boolean => useMediaQuery('(hover: none) and (pointer: coarse)');
