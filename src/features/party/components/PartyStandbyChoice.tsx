/**
 * Host: choose the one backup device [ID: COMP-PARTY-STANDBY-CHOICE] (ADR-0015)
 *
 * The chosen device gets a copy of a running game with secrets and takes the room first if this
 * device is lost. Its owner could read that copy, so switching it on asks first and says so.
 */
import React, { useState } from 'react';
import { FormControlLabel, Switch, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import {
  chosenStandbyId,
  universalPartyManager,
  type PartyPlayer,
  type PartyRoomState,
} from '../../../modules/party';

export const PartyStandbyChoice: React.FC<{ room: PartyRoomState; candidates: PartyPlayer[] }> = ({
  room,
  candidates,
}) => {
  const { t } = useTranslation();
  const [askFor, setAskFor] = useState<string | null>(null);
  const chosen = chosenStandbyId(room);
  const asked = candidates.find((p) => p.id === askFor);
  return (
    <>
      <Typography variant="body2" color="text.secondary">
        {t('party.standby.hint')}
      </Typography>
      {candidates.map((player) => (
        <FormControlLabel
          key={player.id}
          label={t('party.standby.switch', { name: player.name })}
          control={
            <Switch
              checked={player.id === chosen}
              onChange={(_, on) => {
                if (on) setAskFor(player.id);
                else universalPartyManager.chooseStandby(room.roomId, null);
              }}
            />
          }
        />
      ))}
      <ConfirmDialog
        open={asked !== undefined}
        title={t('party.standby.confirmTitle')}
        message={t('party.standby.confirmMessage', { name: asked?.name ?? '' })}
        confirmText={t('party.standby.confirm')}
        cancelText={t('common.cancel')}
        onConfirm={() => {
          if (asked) universalPartyManager.chooseStandby(room.roomId, asked.id);
          setAskFor(null);
        }}
        onCancel={() => setAskFor(null)}
      />
    </>
  );
};
