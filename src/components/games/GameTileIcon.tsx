/**
 * Solid icon plate of a game tile in the area colour (DESIGN.md §6) [ID: COMP-GAME-TILE-ICON]
 */
import React from 'react';
import { Box, useTheme } from '@mui/material';
import { AreaSymbol } from '../brand/AreaSymbol';
import { areaById, type AreaId } from '../../lib/areas';
import { KEEP_COLORS } from '../../lib/themeForcedColors';

export const GameTileIcon: React.FC<{
  area: AreaId;
  /** The game's own icon; without one the plate shows the area symbol. */
  icon?: React.ReactNode;
  compact?: boolean;
}> = ({ area, icon, compact = false }) => {
  const { palette } = useTheme();
  const fill = palette.piece[areaById(area).color];
  const ink = palette.piece.contrastText;
  const plate = compact ? 44 : { xs: 56, sm: 64 };
  return (
    <Box
      sx={{
        width: plate,
        height: plate,
        borderRadius: 3,
        bgcolor: fill,
        ...KEEP_COLORS,
        display: 'grid',
        placeItems: 'center',
        flexShrink: 0,
      }}
    >
      {React.isValidElement<{ sx?: Record<string, unknown> }>(icon) ? (
        React.cloneElement(icon, {
          sx: { fontSize: compact ? 26 : { xs: 32, sm: 36 }, color: ink },
        })
      ) : (
        <AreaSymbol area={area} color={ink} cut={fill} size={compact ? 26 : 34} />
      )}
    </Box>
  );
};
