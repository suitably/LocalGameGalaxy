import React from 'react';
import { alpha, Box, CircularProgress } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useIsSongStarting } from '../hooks/startingSongStore';

interface StartingRingProps {
  songId: unknown;
  /** Diameter in px. */
  size: number;
}

/** Progress ring over a cover while its song is starting; the cover's box is `relative`. */
export const StartingRing: React.FC<StartingRingProps> = ({ songId, size }) => {
  const { t } = useTranslation();
  if (!useIsSongStarting(songId)) return null;
  return (
    <Box
      sx={{
        position: 'absolute',
        inset: 0,
        zIndex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 'inherit',
        bgcolor: (theme) => alpha(theme.palette.background.default, 0.7),
      }}
    >
      <CircularProgress size={size} aria-label={t('melodiq.song_starting')} />
    </Box>
  );
};
