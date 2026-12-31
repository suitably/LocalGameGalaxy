/**
 * What a party device shows while the room is stuck [ID: PARTY-ROOM-STATUS]
 *
 * `PartyRoomConnecting`: the spinner while the host's state is on its way; after
 * `CONNECTING_TOO_LONG_MS` it says so and offers "Try again" and the way back to the party room.
 * It brings `PartyGameWait` and `PartyDeviceNotice` from the start: do not render them next to it.
 * `PartyRoomNotices`: above a running game (or the lobby) when no broker answers, a direct (QR)
 * connection to the host was lost, the host device is gone and took the running game with it, a
 * message was too large for the direct connection, or the host stopped pinging.
 */
import React, { useState } from 'react';
import { Alert, Button, Stack } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { LoadingState } from '../../../components/common/LoadingState';
import { PartyDeviceNotice } from './PartyDeviceNotice';
import { PartyGameWait } from './PartyGameWait';
import { universalPartyManager } from '../logic/universalPartyManager';
import { CONNECTING_TOO_LONG_MS, waitedTooLong } from '../logic/roomHealth';
import { useLostHostNotice } from '../hooks/useLostHostNotice';
import { usePartyRoomHealth } from '../hooks/usePartyRoomHealth';

const BackToRoom: React.FC<{ roomId: string | null }> = ({ roomId }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <Button
      color="inherit"
      size="small"
      onClick={() => navigate(roomId ? `/party?room=${roomId}` : '/party')}
    >
      {t('party.backToLobby')}
    </Button>
  );
};

export const PartyRoomConnecting: React.FC<{
  label: string;
  roomId?: string;
  /** Asks the host again (e.g. a new hello); the brokers are reconnected in any case. */
  onRetry?: () => void;
}> = ({ label, roomId, onRetry }) => {
  const { t } = useTranslation();
  const room = roomId ?? universalPartyManager.getRoomId();
  const health = usePartyRoomHealth(room);
  const [since, setSince] = useState(() => Date.now());
  const tooLong = waitedTooLong(since, health.now, CONNECTING_TOO_LONG_MS);
  const retry = () => {
    health.retry();
    onRetry?.();
    setSince(Date.now());
  };
  return (
    <Stack alignItems="center" gap={2} py={6}>
      <PartyGameWait roomId={room} />
      <PartyDeviceNotice roomId={room} />
      {tooLong ? (
        <>
          <Alert severity="warning" sx={{ width: '100%' }}>
            {t(health.brokerDown ? 'party.status.offline' : 'party.status.noAnswer')}
          </Alert>
          <Stack direction="row" gap={1}>
            <Button variant="contained" onClick={retry}>
              {t('party.status.retry')}
            </Button>
            <BackToRoom roomId={room} />
          </Stack>
        </>
      ) : (
        <LoadingState label={label} sx={{ py: 0 }} />
      )}
    </Stack>
  );
};

interface NoticesProps {
  roomId: string | null;
  /** The device running the game (it stays the game's host after a takeover in the lobby). */
  hostId?: string;
  /** Off in the lobby. */
  showHostAway?: boolean;
}

export const PartyRoomNotices: React.FC<NoticesProps> = (props) => (
  <>
    {props.showHostAway !== false && <PartyGameWait roomId={props.roomId} />}
    <PartyDeviceNotice roomId={props.roomId} />
    <ConnectionNotice {...props} />
  </>
);

const ConnectionNotice: React.FC<NoticesProps> = ({ roomId, hostId, showHostAway = true }) => {
  const { t } = useTranslation();
  const { brokerDown, directLost, hostAway, tooLarge, retry } = usePartyRoomHealth(roomId, hostId);
  const lost = useLostHostNotice(roomId, hostId);
  if (brokerDown && directLost) {
    // No internet and the direct link is gone: only a new scan in the party room helps.
    return (
      <Alert severity="error" sx={{ mb: 2 }} action={<BackToRoom roomId={roomId} />}>
        {t('party.status.directLost')}
      </Alert>
    );
  }
  if (brokerDown) {
    return (
      <Alert
        severity="error"
        sx={{ mb: 2 }}
        action={
          <Button color="inherit" size="small" onClick={retry}>
            {t('party.status.retry')}
          </Button>
        }
      >
        {t('party.status.offline')}
      </Alert>
    );
  }
  if (lost) {
    return (
      <Alert
        severity="warning"
        sx={{ mb: 2 }}
        // In the lobby (`showHostAway` off) there is no way back to offer.
        action={showHostAway ? <BackToRoom roomId={roomId} /> : undefined}
      >
        {t('party.status.hostLost', { name: lost.name })}
      </Alert>
    );
  }
  if (tooLarge) {
    return (
      <Alert severity="warning" sx={{ mb: 2 }}>
        {t('party.status.tooLarge')}
      </Alert>
    );
  }
  if (!showHostAway || !hostAway) return null;
  return (
    <Alert severity="info" sx={{ mb: 2 }} action={<BackToRoom roomId={roomId} />}>
      {t('party.status.hostAway')}
    </Alert>
  );
};
