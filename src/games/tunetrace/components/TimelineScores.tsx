/**
 * How many songs every player or team has on the timeline [ID: GAME-TUNETRACE-TIMELINE-SCORES]
 */
import React from 'react';
import { Chip, Stack } from '@mui/material';
import { PlayerAvatar } from '../../../components/common/PlayerAvatar';
import { pieceColorForSlot } from '../../../lib/themeTokens';
import type { TimelinePlayer } from '../logic/types';

interface TimelineScoresProps {
  players: readonly TimelinePlayer[];
  target: number;
  /** Whose turn it is. */
  currentId: string;
}

export const TimelineScores: React.FC<TimelineScoresProps> = ({ players, target, currentId }) => (
  <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', justifyContent: 'center' }}>
    {players.map(({ id, name, members, songs }, index) => (
      <Chip
        key={id}
        icon={
          <PlayerAvatar
            name={members ? String(index + 1) : name}
            color={pieceColorForSlot(index)}
            size={24}
            sx={{ fontSize: '0.75rem' }}
          />
        }
        label={`${name}: ${songs.length}/${target}`}
        variant="outlined"
        color={id === currentId ? 'primary' : 'default'}
      />
    ))}
  </Stack>
);
