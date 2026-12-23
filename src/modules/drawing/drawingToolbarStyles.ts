import type { SxProps, Theme } from '@mui/material';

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
    ...(active && { bgcolor: 'action.selected', boxShadow: 'inset 0 0 0 2px currentColor' }),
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
    },
    ...(selected && { bgcolor: 'action.selected', boxShadow: 'inset 0 0 0 2px currentColor' }),
  }) satisfies SxProps<Theme>;

/** A line as thick as the pencil draws it: Excalidraw's freehand line is 4.25 × the width. */
export const strokeSampleSx = (width: number) =>
  ({
    width: 26,
    height: Math.round(width * 4.25),
    borderRadius: 5,
    bgcolor: 'currentColor',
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
