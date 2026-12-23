/**
 * Room code with its edit button; a guest leaves here [ID: COMP-PARTY-ROOM-HEADER]
 */
import React from 'react';
import { Box, Chip, IconButton, Tooltip } from '@mui/material';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import { useTranslation } from 'react-i18next';
import { usePageTitle } from '../../../context/titleContextCore';
import type { PartyLobbyController } from '../hooks/usePartyLobbyController';

export const PartyRoomHeader: React.FC<{ lobby: PartyLobbyController }> = ({ lobby }) => {
  const { t } = useTranslation();
  // The page title lives in the global header, not in the content (DESIGN.md §6).
  usePageTitle(t('party.lobbyTitle'));
  const { roomId, setEditRoomOpen, setCustomRoomInput, amIHost, leaveParty } = lobby;
  return (
    <>
      {/* Header */}
      <Box
        display="flex"
        alignItems="center"
        justifyContent="space-between"
        mb={1.5}
        flexWrap="wrap"
        gap={1}
      >
        <Box display="flex" alignItems="center" gap={0.8} flexWrap="wrap">
          <Chip
            label={`${t('party.room')}: ${roomId}`}
            color="primary"
            variant="filled"
            sx={{ fontWeight: 'bold', fontSize: '0.95rem' }}
          />
          {/* A Stammtisch keeps its code: saved entries and links point to it. */}
          {amIHost && !lobby.stammtisch.isStammtisch && (
            <Tooltip title={t('party.editRoomCode')}>
              <IconButton
                aria-label={t('party.editRoomCode')}
                onClick={() => {
                  setCustomRoomInput(roomId);
                  setEditRoomOpen(true);
                }}
              >
                <EditRoundedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
          {!amIHost && (
            <Tooltip title={t('party.leave')}>
              <IconButton color="error" onClick={leaveParty} aria-label={t('party.leave')}>
                <LogoutRoundedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
        </Box>
      </Box>
    </>
  );
};
