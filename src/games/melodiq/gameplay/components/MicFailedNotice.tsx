import React, { useState } from 'react';
import { Alert, Box, Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { TOUCH_TARGET } from '../../../../lib/touchTarget';
import type { MicTrouble } from '../hooks/useMicTrouble';

const buttonSx = { minHeight: TOUCH_TARGET } as const;

/** On the stage while a singer's microphone does not open; the song goes on below it. */
export const MicFailedNotice: React.FC<{ trouble: MicTrouble }> = ({ trouble }) => {
  const { t } = useTranslation();
  const [isDismissed, setIsDismissed] = useState(false);
  if (isDismissed) return null;
  const { failure, names, retry, giveUp } = trouble;
  const dismiss = () => {
    setIsDismissed(true);
    giveUp?.();
  };
  return (
    <Box
      sx={{
        position: 'absolute',
        top: 12,
        left: 12,
        right: 12,
        display: 'flex',
        justifyContent: 'center',
        // Above the transport layer, which spans the stage; below the audio failure
        zIndex: 34,
        pointerEvents: 'none',
      }}
    >
      <Alert severity="warning" sx={{ maxWidth: 560, pointerEvents: 'auto' }}>
        {names === null ? t('melodiq.mic_failed.you') : t('melodiq.mic_failed.singers', { names })}{' '}
        {t(failure === 'denied' ? 'melodiq.mic_failed.denied' : 'melodiq.mic_failed.unavailable')}
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
          <Button color="inherit" variant="outlined" onClick={retry} sx={buttonSx}>
            {t('melodiq.mic_failed.retry')}
          </Button>
          <Button color="inherit" onClick={dismiss} sx={buttonSx}>
            {t('melodiq.mic_failed.dismiss')}
          </Button>
        </Box>
      </Alert>
    </Box>
  );
};
