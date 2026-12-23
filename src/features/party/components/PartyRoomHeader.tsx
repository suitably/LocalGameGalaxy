/**
 * Which room this is; a host who is still alone can join another, a guest leaves here
 * [ID: COMP-PARTY-ROOM-HEADER]
 */
import React from 'react';
import { Box, IconButton, Tooltip, Typography } from '@mui/material';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import { useTranslation } from 'react-i18next';
import { usePageTitle } from '../../../context/titleContextCore';
import type { PartyLobbyController } from '../hooks/usePartyLobbyController';
import { JoinRoomButton } from './JoinRoomButton';

export const PartyRoomHeader: React.FC<{ lobby: PartyLobbyController }> = ({ lobby }) => {
  const { t } = useTranslation();
  // The page title lives in the global header, not in the content (DESIGN.md §6).
  usePageTitle(t('party.lobbyTitle'));
  const { roomId, amIHost, alone, leaveParty } = lobby;
  return (
    <Box
      display="flex"
      alignItems="center"
      justifyContent="space-between"
      flexWrap="wrap"
      columnGap={1}
      minHeight={44}
      mb={1}
    >
      {/* Small on purpose: the code tells rooms apart, it does not open one (#1284). */}
      <Typography variant="body2" color="text.secondary">
        {t('party.roomCode', { code: roomId })}
      </Typography>
      <JoinRoomButton offered={amIHost && alone} sx={{ minHeight: 44 }} />
      {!amIHost && (
        <Tooltip title={t('party.leave')}>
          <IconButton color="error" onClick={leaveParty} aria-label={t('party.leave')}>
            <LogoutRoundedIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      )}
    </Box>
  );
};
