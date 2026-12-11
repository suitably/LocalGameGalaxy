import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Typography } from '@mui/material';

/** The audio URL is resolved after the song data: the error only shows if it stays missing. */
const NO_AUDIO_GRACE_MS = 5000;

export const NoAudioNotice: React.FC = () => {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setFailed(true), NO_AUDIO_GRACE_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <Typography
      color={failed ? 'error' : 'text.secondary'}
      sx={{ textAlign: 'center', position: 'relative', zIndex: 5 }}
    >
      {t(failed ? 'melodiq.session.no_audio_source' : 'melodiq.session.loading')}
    </Typography>
  );
};
