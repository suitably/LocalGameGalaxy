/**
 * A device the room does not recognize [ID: PARTY-DEVICE-NOTICE] (#1228)
 *
 * On the device that decides (the host; about the host, every guest): somebody claims to be a player
 * from a device with another key. Allowing it is the way back for a player who lost the key, and
 * the way in for somebody posing as them, so the text asks to compare the device code.
 * On the device that is refused: why the game does not show, its code and what to do.
 */
import React, { useEffect, useState } from 'react';
import { Alert, AlertTitle, Button, Stack } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { isRefusedInRoom } from '../../room-game';
import { usePartyRoomHealth } from '../hooks/usePartyRoomHealth';
import { universalPartyManager, type UnknownDevice } from '../logic/universalPartyManager';

/** This device's code, `null` until it is known (or without WebCrypto). */
export function useOwnDeviceCode(): string | null {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void universalPartyManager.ownDeviceCode().then((own) => live && setCode(own));
    return () => {
      live = false;
    };
  }, []);
  return code;
}

export const PartyDeviceNotice: React.FC<{ roomId: string | null }> = ({ roomId }) => {
  // Checks again every 2 s.
  usePartyRoomHealth(roomId);
  const [, setAnswered] = useState(0);
  if (!roomId) return null;
  const decide = (device: UnknownDevice, isPlayer: boolean) => {
    universalPartyManager.decideDevice(roomId, device, isPlayer);
    setAnswered((n) => n + 1);
  };
  return (
    <>
      {isRefusedInRoom(roomId) && <DeviceRefused />}
      {universalPartyManager.unknownDevices(roomId).map((device) => (
        <DeviceQuestion key={`${device.id}|${device.key}`} device={device} onDecide={decide} />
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

const DeviceQuestion: React.FC<{
  device: UnknownDevice;
  onDecide: (device: UnknownDevice, isPlayer: boolean) => void;
}> = ({ device, onDecide }) => {
  const { t } = useTranslation();
  const { name, code } = device;
  return (
    <Alert severity="warning" sx={{ mb: 2 }}>
      <AlertTitle>{t('party.device.questionTitle', { name })}</AlertTitle>
      {t('party.device.question', { name, code })}
      <Stack direction="row" flexWrap="wrap" gap={1} mt={1}>
        <Button variant="contained" size="small" onClick={() => onDecide(device, false)}>
          {t('party.device.refuse')}
        </Button>
        <Button color="inherit" size="small" onClick={() => onDecide(device, true)}>
          {t('party.device.allow', { name })}
        </Button>
      </Stack>
    </Alert>
  );
};
