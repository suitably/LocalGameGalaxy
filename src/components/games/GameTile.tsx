import React from 'react';
import { Box, Card, CardActionArea, Typography, useTheme } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { AreaSymbol } from '../brand/AreaSymbol';
import { areaById, type AreaId } from '../../lib/areas';
import { onHover } from '../../lib/hover';
import { GameTileIcon } from './GameTileIcon';
import { transitionOf } from '../../lib/motion';

interface GameTileProps {
  title: string;
  desc: string;
  /** Gives the tile its colour, and its symbol when there is no `icon`. */
  area: AreaId;
  icon?: React.ReactNode;
  /**
   * Where the tile names its area: `wide` leaves the label out on phones, below a heading that
   * already names it (#1378); `never` is for games whose area nobody knows (own games).
   */
  areaLabel?: 'always' | 'wide' | 'never';
  onOpen: () => void;
  /** Level of the tile title: one below the section heading, `h2` where a section has none. */
  titleLevel?: 'h2' | 'h3';
  /** A second action below the tile (the party room's "Join a room"). */
  footer?: React.ReactNode;
}

/**
 * Game tile of the hub and the Spieltisch (DESIGN.md §6): flat card, solid icon plate in the area
 * colour, area label, title, one line of text [ID: COMP-GAME-TILE]
 */
export const GameTile: React.FC<GameTileProps> = ({
  title,
  desc,
  area: areaId,
  icon,
  areaLabel = 'always',
  titleLevel = 'h3',
  onOpen,
  footer,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const area = areaById(areaId);
  const fill = theme.palette.piece[area.color];

  return (
    <Card
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        transition: transitionOf(['transform', 'border-color']),
        ...onHover({ transform: 'translateY(-2px)', borderColor: fill }),
        '&:active': { transform: 'translateY(0)' },
      }}
    >
      <CardActionArea onClick={onOpen} sx={{ flexGrow: 1, p: { xs: 2, sm: 3 } }}>
        <Box
          sx={{
            display: 'flex',
            flexDirection: { xs: 'row', sm: 'column' },
            alignItems: 'flex-start',
            gap: { xs: 2, sm: 1.5 },
            height: '100%',
          }}
        >
          <GameTileIcon area={areaId} icon={icon} />
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: { xs: 0.5, sm: 1.5 } }}>
            {areaLabel !== 'never' && (
              <Box
                sx={{
                  display: { xs: areaLabel === 'wide' ? 'none' : 'inline-flex', sm: 'inline-flex' },
                  alignItems: 'center',
                  gap: 0.75,
                  color: fill,
                }}
              >
                <AreaSymbol
                  area={area.id}
                  color={fill}
                  cut={theme.palette.background.paper}
                  size={16}
                />
                {/* Piece colours are under 4.5:1 on paper: the label text goes neutral in light mode. */}
                <Typography
                  variant="caption"
                  component="span"
                  sx={{ color: theme.palette.mode === 'light' ? 'text.primary' : fill }}
                >
                  {t(area.labelKey)}
                </Typography>
              </Box>
            )}
            {/* Own games are often named after a file: one long word breaks instead of being cut off. */}
            <Typography variant="h5" component={titleLevel} sx={{ overflowWrap: 'anywhere' }}>
              {title}
            </Typography>
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{
                display: { xs: '-webkit-box', sm: 'block' },
                WebkitBoxOrient: 'vertical',
                WebkitLineClamp: 2,
                overflow: 'hidden',
              }}
            >
              {desc}
            </Typography>
          </Box>
        </Box>
      </CardActionArea>
      {footer && <Box sx={{ px: { xs: 2, sm: 3 }, pb: { xs: 2, sm: 3 } }}>{footer}</Box>}
    </Card>
  );
};
