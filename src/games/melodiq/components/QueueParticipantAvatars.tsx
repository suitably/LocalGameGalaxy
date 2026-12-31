import React from 'react';
import { Box } from '@mui/material';
import type { MelodiqParticipant } from '../types';
import { PlayerAvatar } from '../../../components/common/PlayerAvatar';
import { piecePalette } from '../../../lib/themeTokens';
import { singerColor } from '../logic/singerColor';

interface QueueParticipantAvatarsProps {
  participants: MelodiqParticipant[];
  size: number;
  /** Gap (theme units) between avatars, which wrap to more lines; 'stack' overlaps them in one. */
  overlap: number | 'stack';
}

/** Row of round initials in each singer's own hue. */
export const QueueParticipantAvatars: React.FC<QueueParticipantAvatarsProps> = ({
  participants,
  size,
  overlap,
}) => (
  <Box sx={{ display: 'flex', ...(overlap !== 'stack' && { flexWrap: 'wrap', gap: overlap }) }}>
    {participants.map((p, i) => (
      <PlayerAvatar
        key={i}
        name={p.name}
        color={singerColor(p.hue || 0)}
        size={size}
        sx={{
          fontSize: '0.75rem',
          fontWeight: 'normal',
          color: piecePalette.contrastText,
          border: 2,
          borderColor: 'background.paper',
          ml: overlap === 'stack' && i > 0 ? -1 : 0,
        }}
      />
    ))}
  </Box>
);
