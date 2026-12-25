import React from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { clickableProps } from '../../../../lib/a11y';

/** A TV remote has no pointer: with the focus here, its OK key starts the audio. */
const focusOnMount = (element: HTMLElement | null) => element?.focus();

/** Covers a passive screen whose browser wants a tap or key press before it plays audio. */
export const AudioBlockedOverlay: React.FC<{ onUnblock: () => void }> = ({ onUnblock }) => {
  const { t } = useTranslation();
  return (
    <Box
      ref={focusOnMount}
      {...clickableProps(onUnblock)}
      sx={{
        position: 'absolute',
        inset: 0,
        zIndex: 100,
        bgcolor: 'rgba(0,0,0,0.85)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        cursor: 'pointer',
        gap: 2,
      }}
    >
      <Typography variant="h3" sx={{ color: 'text.primary', fontWeight: 'bold' }}>
        {t('melodiq.session.audio_blocked')}
      </Typography>
      <Typography variant="h5" sx={{ color: 'text.secondary' }}>
        {t('melodiq.session.tap_to_start')}
      </Typography>
    </Box>
  );
};
