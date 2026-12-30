import React from 'react';
import { Box, Button, Typography } from '@mui/material';
import MicIcon from '@mui/icons-material/MicRounded';
import { useTranslation } from 'react-i18next';

/** What the microphone is for, and the button after which the browser asks (`useMicrophoneAccess`). */
export const MicrophoneAccessRequest: React.FC<{ onAllow: () => void }> = ({ onAllow }) => {
  const { t } = useTranslation();
  return (
    <Box sx={{ p: 2, bgcolor: 'action.disabledBackground', borderRadius: 2 }}>
      <Typography variant="body2" sx={{ mb: 2 }}>
        {t('settings.audio.ask')}
      </Typography>
      <Button variant="outlined" startIcon={<MicIcon />} onClick={onAllow} fullWidth>
        {t('settings.audio.allow')}
      </Button>
    </Box>
  );
};
