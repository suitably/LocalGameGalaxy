import React, { useState } from 'react';
import { Box, Button, Typography } from '@mui/material';
import AccountCircleIcon from '@mui/icons-material/AccountCircleRounded';
import { useTranslation } from 'react-i18next';
import { useSongs } from '../../hooks/useSongsCore';
import { DeviceUsdbDialog } from '../DeviceUsdbDialog';

/** The Android app as song host: how many songs it stores, and the USDB account they come from. */
export const DeviceSongOptions: React.FC = () => {
  const { t } = useTranslation();
  const { songs } = useSongs();
  const [accountOpen, setAccountOpen] = useState(false);
  const count = songs.filter((song) => song.source === 'device').length;
  return (
    <Box>
      <Button
        variant="outlined"
        startIcon={<AccountCircleIcon />}
        onClick={() => setAccountOpen(true)}
      >
        {t('melodiq.device_songs.usdb_account')}
      </Button>
      <Typography variant="caption" color="text.secondary" display="block" mt={0.5}>
        {t('melodiq.device_songs.title')}: {t('melodiq.device_songs.count', { count })}
      </Typography>
      <DeviceUsdbDialog open={accountOpen} onClose={() => setAccountOpen(false)} />
    </Box>
  );
};
