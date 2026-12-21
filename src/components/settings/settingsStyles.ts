import type { SxProps, Theme } from '@mui/material';

/**
 * Shared styling for all Settings cards and containers (DESIGN.md §6):
 * flat surfaces separated by colour and a subtle border, sun-yellow for the selected item.
 */

// 1. Unified Card Style
export const settingsCardSx: SxProps<Theme> = {
  p: { xs: 2.5, sm: 3, md: 3.5 },
  borderRadius: 5,
  bgcolor: 'background.paper',
  border: 1,
  borderColor: 'divider',
};
