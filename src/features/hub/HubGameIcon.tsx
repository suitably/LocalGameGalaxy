/**
 * Solid icon plate of a hub tile in the area colour (DESIGN.md §6) [ID: COMP-HUB-GAME-ICON]
 */
import React from 'react';
import { Box, useTheme } from '@mui/material';
import { AreaSymbol } from '../../components/brand/AreaSymbol';
import { areaById } from '../../lib/areas';
import type { CatalogEntry } from '../../lib/catalog/types';
import { KEEP_COLORS } from '../../lib/themeForcedColors';

/** A catalogue entry; entries with a page bring their own icon, Spieltisch games show the area symbol. */
export type HubGame = CatalogEntry & { icon?: React.ReactNode };

export const HubGameIcon: React.FC<{ game: HubGame; compact?: boolean }> = ({
  game,
  compact = false,
}) => {
  const { palette } = useTheme();
  const fill = palette.piece[areaById(game.area).color];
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
      {React.isValidElement<{ sx?: Record<string, unknown> }>(game.icon) ? (
        React.cloneElement(game.icon, {
          sx: { fontSize: compact ? 26 : { xs: 32, sm: 36 }, color: ink },
        })
      ) : (
        <AreaSymbol area={game.area} color={ink} cut={fill} size={compact ? 26 : 34} />
      )}
    </Box>
  );
};
