import type { SxProps, Theme } from '@mui/material';
import { SETUP_CARD_PADDING } from '../../lib/setupCard';

/**
 * Shared styling for all Settings cards and containers (DESIGN.md §6):
 * flat surfaces separated by colour and a subtle border, sun-yellow for the selected item.
 */

// 1. Unified Card Style
export const settingsCardSx: SxProps<Theme> = {
  p: SETUP_CARD_PADDING,
  bgcolor: 'background.paper',
  border: 1,
  borderColor: 'divider',
};

/** A chip whose text can be wider than a phone: it wraps instead of leaving its card. */
export const settingsChipWrapSx = {
  height: 'auto',
  maxWidth: '100%',
  '& .MuiChip-label': { whiteSpace: 'normal', py: 0.5 },
} as const;
