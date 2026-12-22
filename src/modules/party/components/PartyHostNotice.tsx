/**
 * What the user decides about who hosts the room [ID: PARTY-HOST-NOTICE] (ADR-0017 §4)
 *
 * - The host is gone and no backup took over: take its place, after a confirmation.
 * - Two devices say that they host while this one arrives: choose by their codes. A screen without
 *   a player shows the codes and waits until only one of them hosts.
 * - Another device goes on saying that it hosts: one line; doing nothing means staying.
 */
import React, { useState } from 'react';
import { Alert, AlertTitle, Button, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { useDeviceCode } from '../hooks/useDeviceCode';
import type { RivalHost } from '../logic/hostWatch';
import {
  universalPartyManager,
  type PartyRoomState,
  type UnknownDevice,
} from '../logic/universalPartyManager';

const playerName = (room: PartyRoomState | null, id?: string): string =>
  room?.players.find((p) => p.id === id)?.name ?? '';

/** Its parent renders it again every 2 s. */
export const PartyHostNotice: React.FC<{ roomId: string }> = ({ roomId }) => {
  const [, setAnswered] = useState(0);
  const decide = (id: string, follow: boolean) => {
    universalPartyManager.decideHost(roomId, id, follow);
    setAnswered((n) => n + 1);
  };
  const choice = universalPartyManager.hostChoice(roomId);
  if (choice.length > 0) return <HostChoice roomId={roomId} hosts={choice} onDecide={decide} />;
  const rival = universalPartyManager.contestedHost(roomId);
  return (
    <>
      <TakeOver roomId={roomId} />
      {rival && <RivalLine rival={rival} onDecide={decide} />}
    </>
  );
};

const TakeOver: React.FC<{ roomId: string }> = ({ roomId }) => {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  if (!universalPartyManager.canClaimHost(roomId)) return null;
  const room = universalPartyManager.getRoomState();
  const host = playerName(room, room?.hostId) || t('party.host.unknown');
  return (
    <>
      <Alert
        severity="warning"
        sx={{ mb: 2 }}
        action={
          <Button color="inherit" size="small" onClick={() => setAsking(true)}>
            {t('party.host.takeOver')}
          </Button>
        }
      >
        {t('party.host.gone', { host })}
      </Alert>
      <ConfirmDialog
        open={asking}
        title={t('party.host.takeOver')}
        message={t('party.host.takeOverConfirm', { host })}
        confirmText={t('party.host.takeOver')}
        onConfirm={() => {
          setAsking(false);
          universalPartyManager.claimHost(roomId);
        }}
        onCancel={() => setAsking(false)}
      />
    </>
  );
};

const RivalLine: React.FC<{
  rival: RivalHost;
  onDecide: (id: string, follow: boolean) => void;
}> = ({ rival: { id, name }, onDecide }) => {
  const { t } = useTranslation();
  const room = universalPartyManager.getRoomState();
  const isMine = room?.hostId === universalPartyManager.getMyPlayerId();
  const host = playerName(room, room?.hostId);
  return (
    <Alert severity="warning" sx={{ mb: 2 }}>
      {t(isMine ? 'party.host.rivalOwn' : 'party.host.rival', { name, host })}
      <Stack direction="row" flexWrap="wrap" gap={1} mt={1}>
        <Button variant="contained" size="small" onClick={() => onDecide(id, false)}>
          {isMine ? t('party.host.keep') : t('party.host.stay', { host })}
        </Button>
        <Button color="inherit" size="small" onClick={() => onDecide(id, true)}>
          {t('party.host.follow', { name })}
        </Button>
      </Stack>
    </Alert>
  );
};

const HostChoice: React.FC<{
  roomId: string;
  hosts: UnknownDevice[];
  onDecide: (id: string, follow: boolean) => void;
}> = ({ roomId, hosts, onDecide }) => {
  const { t } = useTranslation();
  const myId = universalPartyManager.getMyPlayerId();
  const canAnswer = universalPartyManager.getRoomState()?.players.some((p) => p.id === myId);
  return (
    <Alert severity="warning" sx={{ mb: 2 }}>
      <AlertTitle>{t('party.host.choiceTitle')}</AlertTitle>
      {t(canAnswer ? 'party.host.choice' : 'party.host.choiceScreen')}
      <Stack gap={1} mt={1}>
        {hosts.map((host) => (
          <HostOption
            key={host.id}
            roomId={roomId}
            host={host}
            onFollow={canAnswer ? () => onDecide(host.id, true) : undefined}
          />
        ))}
      </Stack>
    </Alert>
  );
};

const HostOption: React.FC<{ roomId: string; host: UnknownDevice; onFollow?: () => void }> = ({
  roomId,
  host,
  onFollow,
}) => {
  const { t } = useTranslation();
  const code = useDeviceCode(roomId, host);
  return (
    <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
      <Typography variant="body2" fontWeight={700}>
        {t('party.host.option', { name: host.name, code: code ?? '…' })}
      </Typography>
      {onFollow && (
        <Button variant="outlined" color="inherit" size="small" disabled={!code} onClick={onFollow}>
          {t('party.host.follow', { name: host.name })}
        </Button>
      )}
    </Stack>
  );
};
