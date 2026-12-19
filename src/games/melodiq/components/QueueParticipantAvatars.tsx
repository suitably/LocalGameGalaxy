import React from 'react';
import { Box } from '@mui/material';
import type { MelodiqParticipant } from '../types';
import { PlayerAvatar } from '../../../components/common/PlayerAvatar';

interface QueueParticipantAvatarsProps {
  participants: MelodiqParticipant[];
  size: number;
  /** Negative spacing (theme units) between avatars; 0.5 adds a gap, 'stack' overlaps them. */
  overlap: number | 'stack';
}

/** Row of round initials in each singer's own hue. */
export const QueueParticipantAvatars: React.FC<QueueParticipantAvatarsProps> = ({
  participants,
  size,
  overlap,
}) => (
  <Box sx={{ display: 'flex', gap: overlap === 'stack' ? 0 : overlap }}>
    {participants.map((p, i) => (
      <PlayerAvatar
        key={i}
        name={p.name}
        color={`hsl(${p.hue || 0}, 80%, 40%)`}
        size={size}
        sx={{
          fontSize: '0.75rem',
          fontWeight: 'normal',
          color: 'common.white',
          border: 2,
          borderColor: 'background.paper',
          ml: overlap === 'stack' && i > 0 ? -1 : 0,
        }}
      />
    ))}
  </Box>
);
