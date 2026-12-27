import React, { useEffect, useState } from 'react';
import { Box, Button, CircularProgress, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

/** After this long without a link the phone says what to check and offers a retry. */
export const CONNECT_HINT_DELAY_MS = 15_000;

/**
 * Blocks the phone's page until the link to the host is up. It covers its positioned parent only,
 * so the global header stays reachable. Phone pages have no home button there, so this one has its
 * own way out: back to the party room, else to the hub.
 */
export const ConnectionOverlay: React.FC<{ message: string; partyRoom?: string | null }> = ({
  message,
  partyRoom,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), CONNECT_HINT_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <Box
      sx={{
        position: 'absolute',
        inset: 0,
        bgcolor: 'background.default',
        zIndex: (theme) => theme.zIndex.drawer,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 3,
        p: 2,
        overflowY: 'auto',
        textAlign: 'center',
      }}
    >
      <CircularProgress aria-hidden />
      <Box role="status">
        <Typography variant="h2" component="h2" sx={{ color: 'text.primary' }}>
          {message}
        </Typography>
        {slow && (
          <Typography sx={{ mt: 2, color: 'text.secondary' }}>
            {t('melodiq.client_connect_slow')}
          </Typography>
        )}
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 2 }}>
        {slow && (
          <Button variant="contained" onClick={() => window.location.reload()}>
            {t('melodiq.retry_connection')}
          </Button>
        )}
        <Button
          variant="outlined"
          onClick={() => navigate(partyRoom ? `/party?room=${partyRoom}` : '/')}
        >
          {t(partyRoom ? 'party.backToLobby' : 'common.home')}
        </Button>
      </Box>
    </Box>
  );
};
