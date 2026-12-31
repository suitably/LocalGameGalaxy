import React from 'react';
import { Alert, Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { libraryShareApi } from '../../../../lib/companion/libraryShareApi';
import { hasPending, pendingComparisons } from '../../../../lib/companion/hostLinkLogic';
import { useDeviceList } from './useDeviceList';

/**
 * The check code on the device that entered the one-time code, until the user has answered on the
 * other one. `connected` changes when a code was redeemed.
 */
export const PairingNotice: React.FC<{ connected: boolean }> = ({ connected }) => {
  const { t } = useTranslation();
  const { devices } = useDeviceList(
    libraryShareApi.hosts,
    libraryShareApi.forgetHost,
    Number(connected),
    hasPending,
  );

  return pendingComparisons(devices).map(({ id, name, check }) => (
    <Alert key={id} severity="info" sx={{ mb: 2 }}>
      {t('server.library_share.check_waiting', { name })}
      <Box sx={{ mt: 1, fontFamily: 'monospace', fontWeight: 700, fontSize: '1.25rem' }}>
        {check}
      </Box>
    </Alert>
  ));
};
