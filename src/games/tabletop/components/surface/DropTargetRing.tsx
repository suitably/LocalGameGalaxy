/**
 * Ring around the deck or pile a dragged card would join [ID: GAME-TABLETOP-DROP-TARGET-RING]
 */
import React from 'react';
import { Box } from '@mui/material';
import type { DeckWidget } from '../../logic/types';
import { darkTokens } from '../../../../lib/themeTokens';

/** Same accent as the outline of a hovered holder (`HolderWidgetView`). */
export const DropTargetRing: React.FC<{ widget: DeckWidget }> = ({ widget: w }) => (
  <Box
    data-drop-target={w.id}
    sx={{
      position: 'absolute',
      left: w.x,
      top: w.y,
      width: w.width,
      height: w.height,
      zIndex: (w.zIndex || 0) + 1,
      transform: w.rotation ? `rotate(${w.rotation}deg)` : undefined,
      borderRadius: 2,
      outline: `3px solid ${darkTokens.accent.main}`,
      pointerEvents: 'none',
    }}
  />
);
