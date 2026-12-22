/**
 * A device the room does not recognize [ID: PARTY-DEVICE-NOTICE] (#1228)
 *
 * On the device that decides (the host; about the host, every guest): somebody claims to be a player
 * from a device with another key. Allowing it is the way back for a player who lost the key, and
 * the way in for somebody posing as them, so the text asks to compare the device code.
 * Who hosts the room is the part of `PartyHostNotice`.
 * On the device that is refused: why the game does not show, its code and what to do.
 */
import React, { useState } from 'react';
import { Alert, AlertTitle, Button, Stack } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { hearsOldAppInRoom, isRefusedInRoom } from '../../room-game';
import { isDeviceKeyTemporary } from '../../room-game/sealed';
import { useDeviceCode, useOwnDeviceCode } from '../hooks/useDeviceCode';
import { usePartyRoomHealth } from '../hooks/usePartyRoomHealth';
import { universalPartyManager, type UnknownDevice } from '../logic/universalPartyManager';
import { PartyHostNotice } from './PartyHostNotice';

export const PartyDeviceNotice: React.FC<{ roomId: string | null }> = ({ roomId }) => {
  // Checks again every 2 s.
  usePartyRoomHealth(roomId);
  const [, setAnswered] = useState(0);
  if (!roomId) return null;
  const decide = (device: UnknownDevice, isPlayer: boolean) => {
    universalPartyManager.decideDevice(roomId, device, isPlayer);
    setAnswered((n) => n + 1);
  };
  const outdated = universalPartyManager.outdatedApps(roomId);
  return (
    <>
      {isRefusedInRoom(roomId) && <DeviceRefused />}
      {isDeviceKeyTemporary(universalPartyManager.getMyPlayerId()) && <TemporaryKey />}
      {hearsOldAppInRoom(roomId) && <OldAppInRoom />}
      {outdated.length > 0 && <OutdatedApps names={outdated} />}
      <PartyHostNotice roomId={roomId} />
      {universalPartyManager.unknownDevices(roomId).map((device) => (
        <DeviceQuestion
          key={`${roomId}|${device.id}|${device.key}`}
          roomId={roomId}
          device={device}
          onDecide={decide}
        />
      ))}
    </>
  );
};

const DeviceRefused: React.FC = () => {
  const { t } = useTranslation();
  const code = useOwnDeviceCode();
  return (
    <Alert severity="warning" sx={{ mb: 2 }}>
      <AlertTitle>{t('party.device.refusedTitle')}</AlertTitle>
      {t('party.device.refused', { code: code ?? '…' })}
    </Alert>
  );
};

const TemporaryKey: React.FC = () => {
  const { t } = useTranslation();
  return (
    <Alert severity="info" sx={{ mb: 2 }}>
      {t('party.device.temporary')}
    </Alert>
  );
};

const OldAppInRoom: React.FC = () => {
  const { t } = useTranslation();
  return (
    <Alert severity="warning" sx={{ mb: 2 }}>
      <AlertTitle>{t('party.device.oldAppTitle')}</AlertTitle>
      {t('party.device.oldApp')}
    </Alert>
  );
};

const OutdatedApps: React.FC<{ names: string[] }> = ({ names }) => {
  const { t } = useTranslation();
  return (
    <Alert severity="warning" sx={{ mb: 2 }}>
      <AlertTitle>{t('party.device.outdatedTitle')}</AlertTitle>
      {t('party.device.outdated', { names: names.join(', ') })}
    </Alert>
  );
};

const DeviceQuestion: React.FC<{
  roomId: string;
  device: UnknownDevice;
  onDecide: (device: UnknownDevice, isPlayer: boolean) => void;
}> = ({ roomId, device, onDecide }) => {
  const { t } = useTranslation();
  const { name } = device;
  const code = useDeviceCode(roomId, device);
  return (
    <Alert severity="warning" sx={{ mb: 2 }}>
      <AlertTitle>{t('party.device.questionTitle', { name })}</AlertTitle>
      {t('party.device.question', { name, code: code ?? '…' })}
      <Stack direction="row" flexWrap="wrap" gap={1} mt={1}>
        <Button variant="contained" size="small" onClick={() => onDecide(device, false)}>
          {t('party.device.refuse')}
        </Button>
        <Button
          color="inherit"
          size="small"
          disabled={!code}
          onClick={() => onDecide(device, true)}
        >
          {t('party.device.allow', { name })}
        </Button>
      </Stack>
    </Alert>
  );
};
