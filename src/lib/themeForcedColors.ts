/**
 * Contrast themes of the system (`forced-colors: active`, e.g. Windows "Contrast themes").
 *
 * The browser replaces every background there, so a state shown by a fill alone disappears. What is
 * chosen takes the system's own selection colours instead (docs/tech/styling.md, "Contrast themes").
 */
export const FORCED_COLORS = '@media (forced-colors: active)';

const MUI_SELECTED = ['ToggleButton', 'ListItemButton', 'MenuItem', 'Tab', 'TableRow'].map(
  (name) => `.Mui${name}-root.Mui-selected`,
);

/** `Button` and `Chip` have no selected state of their own; their ARIA state says it. */
const ARIA_SELECTED = ['Button', 'Chip'].flatMap((name) =>
  ['pressed', 'checked', 'selected'].map((state) => `.Mui${name}-root[aria-${state}="true"]`),
);

const CHOSEN = [...MUI_SELECTED, ...ARIA_SELECTED].join(', ');

/** Global rules; `!important` because a component's own `sx` fill would win otherwise. */
export const forcedColorsBaseline = {
  [FORCED_COLORS]: {
    [CHOSEN]: {
      // Otherwise the browser paints a plate in the page colour behind the text.
      forcedColorAdjust: 'none',
      backgroundColor: 'Highlight !important',
      borderColor: 'Highlight !important',
      // The edge of a primary button keeps its own yellow otherwise.
      boxShadow: 'none !important',
      color: 'HighlightText !important',
      // The focus ring lies outside, on the page.
      outlineColor: 'CanvasText !important',
      // Children inherit `forced-color-adjust`, so their own colours would come back.
      '& *': {
        backgroundColor: 'transparent !important',
        color: 'inherit !important',
      },
    },
  },
} as const;
