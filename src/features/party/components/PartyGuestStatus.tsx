/**
 * Guest: whose turn it is while no game runs [ID: COMP-PARTY-GUEST-STATUS]
 */
import React from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { PartyLobbyController } from '../hooks/usePartyLobbyController';

export const PartyGuestStatus: React.FC<{ lobby: PartyLobbyController }> = ({ lobby }) => {
  const { t } = useTranslation();
  if (lobby.amIHost || lobby.roomState?.status === 'in_game') return null;
  return (
    <Box role="status" sx={{ p: 2, mb: 2, borderRadius: 3, bgcolor: 'action.hover' }}>
      <Typography variant="subtitle1" fontWeight={800}>
        {t('party.guestWaitingPrompt')}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {t('party.guestWaitingHint')}
      </Typography>
    </Box>
  );
};
