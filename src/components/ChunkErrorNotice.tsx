/**
 * A part of the app could not be loaded: no connection, or a new version replaced it
 * [ID: COMP-CHUNK-ERROR]
 */
import { useState, useSyncExternalStore } from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { isOffline } from '../lib/chunkReload';

function onConnectionChange(listener: () => void) {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
}

export function ChunkErrorNotice() {
  const { t } = useTranslation();
  const [failedOffline] = useState(isOffline);
  const offline = useSyncExternalStore(onConnectionChange, isOffline);

  // "Try again" is a reload: React.lazy keeps the failed import for the life of the page.
  return (
    <Box sx={{ p: 4, textAlign: 'center' }}>
      <Typography variant="h6" component="p" gutterBottom>
        {t(failedOffline ? 'common.offlineChunk' : 'common.updateAvailable')}
      </Typography>
      <Stack direction="row" justifyContent="center" flexWrap="wrap" useFlexGap gap={1}>
        <Button variant="contained" disabled={offline} onClick={() => window.location.reload()}>
          {t(failedOffline ? 'common.retry' : 'common.reloadPage')}
        </Button>
        {failedOffline && (
          <Button component={Link} to="/">
            {t('common.home')}
          </Button>
        )}
      </Stack>
    </Box>
  );
}
