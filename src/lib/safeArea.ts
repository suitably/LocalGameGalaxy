/**
 * Safe-area inset strings for `sx` / inline styles. One canonical form:
 * the `--safe-area-inset-*` variables (set on :root in `src/index.css`, overridden at runtime by
 * `capacitor-plugin-safe-area` on Android edge-to-edge), falling back to `env()` and then `0px`.
 * See docs/tech/styling.md §4. Never write `env(safe-area-inset-*)` directly in components.
 */

type Edge = 'top' | 'bottom' | 'left' | 'right';

const inset = (edge: Edge): string =>
  `var(--safe-area-inset-${edge}, env(safe-area-inset-${edge}, 0px))`;

const toCss = (value: number | string): string =>
  typeof value === 'number' ? `${value}px` : value;

export const SAFE_TOP = inset('top');
export const SAFE_BOTTOM = inset('bottom');
export const SAFE_LEFT = inset('left');
export const SAFE_RIGHT = inset('right');

/** `max(<min>, <top inset>)`: at least `min`, more when the system bars need it. */
export const safeTop = (min: number | string): string => `max(${toCss(min)}, ${SAFE_TOP})`;

/** `max(<min>, <bottom inset>)`: at least `min`, more when the system bars need it. */
export const safeBottom = (min: number | string): string => `max(${toCss(min)}, ${SAFE_BOTTOM})`;

/** `calc(<extra> + <bottom inset>)`: `extra` spacing on top of the inset. */
export const safeBottomPlus = (extra: number | string): string =>
  `calc(${toCss(extra)} + ${SAFE_BOTTOM})`;
