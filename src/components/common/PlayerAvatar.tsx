import React from 'react';
import Avatar from '@mui/material/Avatar';
import type { SxProps, Theme } from '@mui/material/styles';
import { initialOf } from '../../lib/utils/initials';

interface PlayerAvatarProps {
  name: string | null | undefined;
  /** Background colour (any CSS colour or theme token such as `primary.main`). */
  color?: string;
  /** Width and height in px; omitted keeps the MUI default. */
  size?: number;
  /** Shown when the name is empty. */
  fallback?: string;
  sx?: SxProps<Theme>;
}

/** Round avatar showing a player's initial on a colour; use for rosters, lists and score rows. */
export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({ name, color, size, fallback, sx }) => (
  <Avatar
    aria-hidden
    sx={[
      { fontWeight: 700 },
      color !== undefined && { bgcolor: color },
      size !== undefined && { width: size, height: size },
      ...(Array.isArray(sx) ? sx : [sx]),
    ]}
  >
    {initialOf(name, fallback)}
  </Avatar>
);
