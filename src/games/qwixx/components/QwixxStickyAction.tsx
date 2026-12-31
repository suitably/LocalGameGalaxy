/**
 * Centred action pinned to the bottom of the scrolling sheet, above the safe area [ID: GAME-QWIXX-STICKY-ACTION]
 */
import React from 'react';
import { Box } from '@mui/material';
import { safeBottom } from '../../../lib/safeArea';

export const QwixxStickyAction: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Box
    sx={{
      position: 'sticky',
      bottom: safeBottom(12),
      display: 'flex',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: 1,
      mt: 2,
      zIndex: 2,
    }}
  >
    {children}
  </Box>
);
