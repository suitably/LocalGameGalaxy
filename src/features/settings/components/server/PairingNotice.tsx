import React from 'react';
import { Alert, Box, Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { libraryShareApi } from '../../../../lib/companion/libraryShareApi';
import { hasPending, pendingComparisons } from '../../../../lib/companion/hostLinkLogic';
import { useDeviceList } from './useDeviceList';

/**
 * The check code on the device that entered the one-time code. Its user answers here as well as on
 * the other one; "Does not match" is the default and forgets the device. `connected` changes when a
 * code was redeemed.
 */
export const PairingNotice: React.FC<{ connected: boolean }> = ({ connected }) => {
  const { t } = useTranslation();
  const { devices, error, remove, change } = useDeviceList(
    libraryShareApi.hosts,
    libraryShareApi.forgetHost,
    Number(connected),
    hasPending,
  );

  return (
    <>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {pendingComparisons(devices).map(({ id, name, check }) => (
        <Alert key={id} severity="info" sx={{ mb: 2 }}>
          {t('server.library_share.check_waiting', { name })}
          <Box sx={{ my: 1, fontFamily: 'monospace', fontWeight: 700, fontSize: '1.25rem' }}>
            {check}
          </Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            <Button variant="contained" onClick={() => void remove(id)}>
              {t('server.library_share.check_mismatch')}
            </Button>
            <Button
              color="inherit"
              onClick={() => void change(() => libraryShareApi.confirmHost(id, check))}
            >
              {t('server.library_share.check_match')}
            </Button>
          </Box>
        </Alert>
      ))}
    </>
  );
};
