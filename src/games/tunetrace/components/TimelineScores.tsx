/**
 * How many songs every player or team has on the timeline [ID: GAME-TUNETRACE-TIMELINE-SCORES]
 */
import React from 'react';
import { Chip, Stack } from '@mui/material';
import { PlayerAvatar } from '../../../components/common/PlayerAvatar';
import { pieceColorForSlot } from '../../../lib/themeTokens';
import { badgeOf } from '../logic/teams';
import type { TimelinePlayer } from '../logic/types';

interface TimelineScoresProps {
  players: readonly TimelinePlayer[];
  target: number;
  /** Whose turn it is; null when the game is over. */
  currentId: string | null;
}

export const TimelineScores: React.FC<TimelineScoresProps> = ({ players, target, currentId }) => (
  <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', justifyContent: 'center' }}>
    {players.map((player, index) => (
      <Chip
        key={player.id}
        icon={
          <PlayerAvatar
            name={badgeOf(player, index)}
            color={pieceColorForSlot(index)}
            size={24}
            sx={{ fontSize: '0.75rem' }}
          />
        }
        label={`${player.name}: ${player.songs.length}/${target}`}
        variant="outlined"
        color={player.id === currentId ? 'primary' : 'default'}
      />
    ))}
  </Stack>
);
