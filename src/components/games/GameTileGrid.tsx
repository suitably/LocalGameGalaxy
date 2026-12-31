/**
 * Grid of game tiles: as many columns as fit, so wide screens fill the row instead of growing
 * three tiles (#923) [ID: COMP-GAME-TILE-GRID]
 */
import React from 'react';
import { Box } from '@mui/material';

export const GameTileGrid: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Box
    sx={{
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))',
      gap: { xs: 2, sm: 3 },
    }}
  >
    {children}
  </Box>
);
