import React from 'react';
import { Box, CircularProgress, Typography } from '@mui/material';
import type { SxProps, Theme } from '@mui/material';
import { useTranslation } from 'react-i18next';

export interface LoadingStateProps {
  /** Visible text under the spinner (also used as the accessible name). */
  label?: string;
  /** Spinner diameter in px (default 40, the MUI default). */
  size?: number;
  /** Reduces padding for use inside dense areas. */
  dense?: boolean;
  /** Fills the parent (height 100%, flex 1) and centres the spinner without padding. */
  fullHeight?: boolean;
  /** Extra styles, e.g. `{ minHeight: '100dvh' }` for a full-screen fallback. */
  sx?: SxProps<Theme>;
}

/** Centred spinner for a loading section or screen; announces itself as a status region. */
export const LoadingState: React.FC<LoadingStateProps> = ({
  label,
  size,
  dense = false,
  fullHeight = false,
  sx,
}) => {
  const { t } = useTranslation();
  const name = label ?? t('common.loading', 'Loading…');
  return (
    <Box
      role="status"
      aria-label={name}
      sx={[
        {
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 2,
          px: 2,
          ...(fullHeight ? { height: '100%', flex: 1 } : { py: dense ? 2 : 4 }),
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      <CircularProgress size={size} />
      {label && (
        <Typography color="text.secondary" textAlign="center">
          {label}
        </Typography>
      )}
    </Box>
  );
};
