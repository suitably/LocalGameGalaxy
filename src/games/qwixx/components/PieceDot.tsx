import React from 'react';
import { Box } from '@mui/material';
import type { RowColor } from '../logic/types';
import { KEEP_COLORS } from '../../../lib/themeForcedColors';

/** Small dot in a row colour; the ink outline keeps light colours visible on paper. */
export const PieceDot: React.FC<{ color: RowColor }> = ({ color }) => (
  <Box
    sx={{
      width: 10,
      height: 10,
      flexShrink: 0,
      borderRadius: '50%',
      bgcolor: `piece.${color}`,
      border: '1px solid',
      borderColor: 'text.primary',
      ...KEEP_COLORS,
    }}
  />
);
