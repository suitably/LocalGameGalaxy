/**
 * The chips of every player or team, with a button for one less and one more [ID: GAME-TUNETRACE-CHIP-LIST]
 */
import React from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { PlayerAvatar } from '../../../components/common/PlayerAvatar';
import { pieceColorForSlot } from '../../../lib/themeTokens';
import { badgeOf } from '../logic/teams';
import type { ChipTable, TimelinePlayer } from '../logic/types';
import { ChipCounter } from './ChipCounter';

interface ChipListProps {
  players: readonly TimelinePlayer[];
  held: ChipTable['held'];
  onChips: (playerId: string, by: number) => void;
  /** Songs that win: shows how many everybody has. */
  target?: number;
  /** Whose turn it is. */
  currentId?: string;
}

export const ChipList: React.FC<ChipListProps> = ({
  players,
  held,
  onChips,
  target,
  currentId,
}) => {
  const { t } = useTranslation();
  return (
    <Box
      component="ul"
      aria-label={t('games.tunetrace.chips.title')}
      sx={{ listStyle: 'none', m: 0, p: 0, textAlign: 'start' }}
    >
      {players.map(({ id, name, members, songs }, index) => (
        <Box
          component="li"
          key={id}
          aria-current={id === currentId || undefined}
          sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 48 }}
        >
          <PlayerAvatar
            name={badgeOf({ id, name, members }, index)}
            color={pieceColorForSlot(index)}
            size={32}
            sx={{ fontSize: '1rem' }}
          />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography
              color={id === currentId ? 'primary' : undefined}
              sx={{ fontWeight: id === currentId ? 700 : undefined, overflowWrap: 'anywhere' }}
            >
              {name}
            </Typography>
            {target !== undefined && (
              <Typography variant="body2" color="text.secondary">
                {t('games.tunetrace.chips.songs_of', { count: songs.length, target })}
              </Typography>
            )}
          </Box>
          <ChipCounter name={name} count={held[id] ?? 0} onChange={(by) => onChips(id, by)} />
        </Box>
      ))}
    </Box>
  );
};
