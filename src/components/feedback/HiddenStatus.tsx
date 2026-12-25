/**
 * A polite live region that only screen readers get [ID: COMP-HIDDEN-STATUS]
 *
 * Keep it mounted and change its text: a region that appears together with its text says nothing.
 */
import React from 'react';
import { Box } from '@mui/material';
import { HIDDEN_ON_SCREEN } from './hiddenOnScreen';

export const HiddenStatus: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Box role="status" sx={HIDDEN_ON_SCREEN}>
    {children}
  </Box>
);
