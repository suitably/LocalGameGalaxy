/**
 * Guest: what this device waits for while no game runs [ID: COMP-PARTY-GUEST-STATUS]
 */
import React from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { chosenGameOf, universalPartyManager, usePartyRoomHealth } from '../../../modules/party';
import type { PartyLobbyController } from '../hooks/usePartyLobbyController';
import { guestStatus } from '../logic/guestStatus';
import { partyGameTitle } from '../logic/partyGameTitles';
import { JoinRoomButton } from './JoinRoomButton';

const GuestStatusBox: React.FC<{ lobby: PartyLobbyController }> = ({ lobby }) => {
  const { t } = useTranslation();
  const { roomId, roomState, players, seated } = lobby;
  // Checks again every 2 s.
  const { hostAway, brokerDown } = usePartyRoomHealth(roomId);
  const hostId = roomState?.hostId;
  const status = guestStatus({
    hostName: players.find((p) => p.id === hostId)?.name,
    isHostHere: Boolean(hostId && universalPartyManager.isPresent(hostId)),
    hostAway,
    brokerDown,
    chosen: chosenGameOf(roomState),
    seated,
  });

  const texts = (): [title: string, hint?: string] => {
    switch (status.kind) {
      case 'looking':
        return [t('party.guestStatus.looking')];
      case 'noHost':
        return status.hostName
          ? [
              t('party.guestStatus.hostSilent', { name: status.hostName }),
              t('party.guestStatus.hostSilentHint', { name: status.hostName }),
            ]
          : [t('party.guestStatus.noHost'), t('party.guestStatus.noHostHint')];
      case 'choosing':
        return [t('party.guestWaitingPrompt'), t('party.guestWaitingHint')];
      case 'next':
        return [
          t('party.guestStatus.next', {
            game: partyGameTitle(t, status.game.gameType, status.game.gameId),
          }),
          status.missing
            ? t('party.guestStatus.morePlayers', status.missing)
            : t('party.guestWaitingHint'),
        ];
    }
  };
  const [title, hint] = texts();

  return (
    <Box sx={{ p: 2, mb: 2, borderRadius: 3, bgcolor: 'action.hover' }}>
      <Box role="status">
        <Typography variant="subtitle1" fontWeight={800}>
          {title}
        </Typography>
        {hint && (
          <Typography variant="body2" color="text.secondary">
            {hint}
          </Typography>
        )}
      </Box>
      {/* Always mounted: its dialog stays open when the host comes back meanwhile. */}
      <JoinRoomButton
        offered={status.kind === 'noHost'}
        variant="outlined"
        sx={{ display: 'flex', minHeight: 44, mt: 1.5 }}
      />
    </Box>
  );
};

export const PartyGuestStatus: React.FC<{ lobby: PartyLobbyController }> = ({ lobby }) =>
  lobby.amIHost || lobby.roomState?.status === 'in_game' ? null : <GuestStatusBox lobby={lobby} />;
