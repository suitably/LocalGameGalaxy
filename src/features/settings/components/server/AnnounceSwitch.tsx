import React from 'react';
import { Box, FormControlLabel, Switch, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useHostsOnNetwork } from './useHostsOnNetwork';

/** Whether this host shows up in the other hosts' list. */
export const AnnounceSwitch: React.FC = () => {
  const { t } = useTranslation();
  const { network, announce } = useHostsOnNetwork();
  if (!network?.available || !network.canAnnounce) return null;

  return (
    <Box sx={{ mt: 2 }}>
      <FormControlLabel
        control={<Switch checked={network.announce} onChange={(_, on) => announce(on)} />}
        label={t('server.library_share.announce')}
      />
      <Typography variant="body2" color="text.secondary">
        {t('server.library_share.announce_desc')}
      </Typography>
    </Box>
  );
};
