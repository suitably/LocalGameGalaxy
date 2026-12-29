/**
 * Contrast themes of the system (`forced-colors: active`, e.g. Windows "Contrast themes").
 *
 * The browser replaces every background there, so what is shown by a fill alone disappears. What is
 * chosen takes the system's own selection colours, sliders, progress bars and filled buttons get
 * system colours of their own (docs/tech/styling.md, "Contrast themes").
 */
export const FORCED_COLORS = '@media (forced-colors: active)';

/**
 * For an element whose colour is its content (a swatch, a die, a game board): it and what lies in it
 * keep their own colours; a border or outline it has lies on the page and takes the colour of the text.
 */
export const KEEP_COLORS = {
  [FORCED_COLORS]: {
    forcedColorAdjust: 'none',
    // Under the pointer too: the hover styles of a component would win otherwise.
    '&, &:hover': { borderColor: 'CanvasText' },
    // The focus ring too: its own yellow is lost on a white page.
    '&, &:focus-visible, &.Mui-focusVisible': { outlineColor: 'CanvasText' },
  },
} as const;

/**
 * For a playing card. Cards overlap and are mostly white: the black line separates it from a card
 * beneath it, the one in the colour of the text a dark card from a dark page.
 */
export const KEEP_CARD_COLORS = {
  [FORCED_COLORS]: {
    ...KEEP_COLORS[FORCED_COLORS],
    '&, &:hover': {
      borderColor: 'transparent',
      boxShadow: '0 0 0 1px black, 0 0 0 2px CanvasText',
    },
  },
} as const;

const MUI_SELECTED = ['ToggleButton', 'ListItemButton', 'MenuItem', 'Tab', 'TableRow'].map(
  (name) => `.Mui${name}-root.Mui-selected`,
);

/** `Button` and `Chip` have no selected state of their own; their ARIA state says it. */
const ARIA_SELECTED = ['Button', 'Chip'].flatMap((name) =>
  ['pressed', 'checked', 'selected'].map((state) => `.Mui${name}-root[aria-${state}="true"]`),
);

const CHOSEN = [...MUI_SELECTED, ...ARIA_SELECTED].join(', ');

/** Without the chosen ones: those are filled. */
const FILLED_BUTTONS = ['.MuiButton-contained', '.MuiFab-root']
  .map(
    (name) => `${name}:not([aria-pressed="true"], [aria-checked="true"], [aria-selected="true"])`,
  )
  .join(', ');

/** Fill of a part that is nothing but a fill. */
const fill = (color: string) => ({
  forcedColorAdjust: 'none',
  backgroundColor: `${color} !important`,
});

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
    // Drawn inside, so the size stays; heavier than the 1px border of a secondary button. An outline,
    // so the focus ring takes its place.
    [FILLED_BUTTONS]: {
      '&:not(:focus-visible, .Mui-focusVisible)': {
        outline: '2px solid ButtonText',
        outlineOffset: '-2px',
      },
      '&.Mui-disabled': { outlineColor: 'GrayText' },
    },
    '.MuiSlider-root': {
      '& .MuiSlider-rail': { ...fill('ButtonText'), opacity: 1 },
      '& .MuiSlider-track': { ...fill('Highlight'), borderColor: 'Highlight !important' },
      '& .MuiSlider-thumb': {
        ...fill('ButtonText'),
        // The halo of MUI is a shadow in the primary colour.
        boxShadow: 'none !important',
        '&.Mui-focusVisible': { outline: '3px solid CanvasText', outlineOffset: 2 },
      },
      '&.Mui-disabled': {
        '& .MuiSlider-rail, & .MuiSlider-track, & .MuiSlider-thumb': {
          backgroundColor: 'GrayText !important',
          borderColor: 'GrayText !important',
        },
      },
    },
    // The edge of what lies over the page is a shadow or the change of fill. Two classes for the
    // popover (and menu): its own `outline: 0` would win over one.
    '.MuiDialog-paper, .MuiPopover-root .MuiPopover-paper': { outline: '1px solid CanvasText' },
    '.MuiLinearProgress-root': {
      outline: '1px solid CanvasText',
      '& .MuiLinearProgress-bar': fill('Highlight'),
    },
  },
} as const;
