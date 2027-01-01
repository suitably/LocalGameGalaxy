import type { SxProps, Theme } from '@mui/material';
import { FORCED_COLORS, KEEP_COLORS } from '../../lib/themeForcedColors';

/** The tool or colour in use; contrast themes drop fill and shadow, a border stays. */
const activeSx = {
  bgcolor: 'action.selected',
  boxShadow: 'inset 0 0 0 2px currentColor',
  [FORCED_COLORS]: { border: '3px solid Highlight' },
};

/** Tools and colours in two rows of 48px targets; side by side where both fit (landscape). */
export const drawingToolbarSx: SxProps<Theme> = {
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'center',
  flexShrink: 0,
  borderBottom: '1px solid',
  borderColor: 'divider',
  '& > div': { display: 'flex', justifyContent: 'space-around', flex: '1 1 336px', maxWidth: 480 },
};

export const toolButtonSx = (active: boolean) =>
  ({
    width: 48,
    height: 48,
    borderRadius: 2,
    color: 'text.primary',
    ...(active && activeSx),
  }) satisfies SxProps<Theme>;

export const swatchSx = (color: string, selected: boolean) =>
  ({
    width: 48,
    height: 48,
    borderRadius: 2,
    color: 'text.primary',
    '&::before': {
      content: '""',
      width: 28,
      height: 28,
      borderRadius: '50%',
      bgcolor: color,
      border: '1px solid',
      borderColor: 'text.secondary',
      ...KEEP_COLORS,
    },
    ...(selected && activeSx),
  }) satisfies SxProps<Theme>;

/** A line as thick as the pencil draws it: Excalidraw's freehand line is 4.25 × the width. */
export const strokeSampleSx = (width: number) =>
  ({
    width: 26,
    height: Math.round(width * 4.25),
    borderRadius: 5,
    bgcolor: 'currentColor',
    // As a shadow: the fill of what lies in a chosen menu entry is cleared.
    [FORCED_COLORS]: {
      forcedColorAdjust: 'none',
      // The text colour of the app may be the colour of the page here; a chosen entry has its own.
      color: 'CanvasText',
      boxShadow: 'inset 0 0 0 26px currentColor',
    },
  }) satisfies SxProps<Theme>;

/**
 * Excalidraw's phone chrome while `DrawingToolbar` replaces it. The bottom bar with its menu,
 * shape properties, duplicate and delete comes back for the tools that need it.
 */
export const replacedExcalidrawChromeSx = (sketching: boolean) =>
  ({
    '& .excalidraw .App-top-bar': { display: 'none' },
    ...(sketching && {
      '& .excalidraw .App-toolbar-content, & .excalidraw .App-mobile-menu': { display: 'none' },
      '& .excalidraw .App-bottom-bar .Island': { bgcolor: 'transparent', boxShadow: 'none' },
    }),
  }) satisfies SxProps<Theme>;

/**
 * Bigger icons in Excalidraw's own toolbar, for fingers. `!important` beats Excalidraw's size
 * classes; selectors checked against @excalidraw/excalidraw 0.18.
 *
 * "Web Embed" is hidden, as nothing is embedded (#2142), and so is "Mermaid to Excalidraw", which has the
 * same test id, with the heading above it: its code is not in the build (`noMermaid.ts`, #2597).
 */
export const excalidrawToolIconSx = {
  '& .excalidraw .dropdown-menu .dropdown-menu-item[data-testid="toolbar-embeddable"]': {
    display: 'none',
  },
  '& .excalidraw div:has(+ [data-testid="toolbar-embeddable"])': { display: 'none' },
  '& .excalidraw .ToolIcon__icon': { width: '2rem !important', height: '2rem !important' },
  '& .excalidraw .ToolIcon__icon svg': { width: '100% !important', height: '100% !important' },
} satisfies SxProps<Theme>;
