import React, { type ReactNode } from 'react';
import { Stack } from '@mui/material';
import { GameLayout } from './GameLayout';

/**
 * Column of a game's start screen [ID: COMP-SETUP-LAYOUT]
 *
 * Owns width, distance below the header and the gap between the parts (DESIGN.md §4), so the cards
 * stay in place from game to game (#2377). Every child is one part of the column: it sets no
 * `maxWidth`, outer padding or margin of its own.
 */
export const SetupLayout: React.FC<{ children: ReactNode }> = ({ children }) => (
  <GameLayout maxWidth="sm" disablePadding>
    <Stack spacing={3} data-testid="setup-column" sx={{ py: { xs: 2, sm: 3 } }}>
      {children}
    </Stack>
  </GameLayout>
);
