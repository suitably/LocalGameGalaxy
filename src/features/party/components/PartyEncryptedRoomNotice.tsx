import React, { useEffect, useState } from 'react';
import { Alert } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { partyMailbox } from '../../../modules/party';
import type { PartyLobbyController } from '../hooks/usePartyLobbyController';
import { JoinRoomButton } from './JoinRoomButton';

/**
 * Shown when this device cannot read the room: it has no key because it was opened without the
 * host's invite link (`lobby.locked`, said at once), or its key does not fit what it hears
 * (ADR 0009).
 */
export const PartyEncryptedRoomNotice: React.FC<{
  lobby: Pick<PartyLobbyController, 'roomId' | 'locked'>;
}> = ({ lobby: { roomId, locked } }) => {
  const { t } = useTranslation();
  const [lockedRoom, setLockedRoom] = useState<string | null>(null);

  useEffect(
    () =>
      partyMailbox.onLockedChannel((channelId) => {
        if (channelId === `party_${roomId}`) setLockedRoom(roomId);
      }),
    [roomId],
  );

  if (!locked && lockedRoom !== roomId) return null;
  return (
    <Alert severity="warning" sx={{ mb: 2 }}>
      {t('party.encrypted_room_hint')}
      <JoinRoomButton variant="outlined" sx={{ display: 'flex', minHeight: 44, mt: 1.5 }} />
    </Alert>
  );
};
