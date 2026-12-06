import type { SxProps, Theme } from '@mui/material';

/**
 * A phone in landscape: too little height to stack a header, the canvas and the submit button (#909).
 * Same threshold as Melodiq Notes' immersive mode.
 */
export const SHORT_LANDSCAPE_MEDIA = '@media (orientation: landscape) and (max-height: 500px)';

/**
 * Grid of `DrawingCanvas`: header, canvas and actions stacked. With a header on a short landscape
 * screen the canvas takes the full height and the header and the actions move into a side column.
 */
export const drawingCanvasGridSx = (hasHeader: boolean): SxProps<Theme> => ({
  flexGrow: 1,
  minHeight: 0,
  height: '100%',
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gridTemplateRows: 'auto minmax(0, 1fr) auto',
  gridTemplateAreas: '"header" "canvas" "actions"',
  touchAction: 'none',
  ...(hasHeader && {
    [SHORT_LANDSCAPE_MEDIA]: {
      gridTemplateColumns: 'minmax(0, 1fr) minmax(180px, 30%)',
      gridTemplateRows: 'minmax(0, 1fr) auto',
      gridTemplateAreas: '"canvas header" "canvas actions"',
      columnGap: 1,
    },
  }),
});

export const drawingCanvasHeaderSx: SxProps<Theme> = {
  gridArea: 'header',
  minHeight: 0,
  overflowY: 'auto',
};

export const drawingCanvasActionsSx = (hasHeader: boolean): SxProps<Theme> => ({
  gridArea: 'actions',
  pt: { xs: 1, sm: 2 },
  pb: { xs: 0.5, sm: 1 },
  ...(hasHeader && { [SHORT_LANDSCAPE_MEDIA]: { pt: 1, pb: 0 } }),
});

/** The "draw something first" warning, compact in the side column. */
export const drawingCanvasAlertSx = (hasHeader: boolean): SxProps<Theme> => ({
  mb: 1,
  ...(hasHeader && {
    [SHORT_LANDSCAPE_MEDIA]: { py: 0, px: 1, fontSize: '0.8rem', '& .MuiAlert-icon': { mr: 0.5 } },
  }),
});
