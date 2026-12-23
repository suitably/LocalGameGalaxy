/**
 * This device's own switches: let others play for me, only watch [ID: COMP-PARTY-SEAT-SWITCHES]
 */
import React from 'react';
import { FormControlLabel, Switch, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { universalPartyManager } from '../../../modules/party';
import type { PartyLobbyController } from '../hooks/usePartyLobbyController';

const LabelledSwitch: React.FC<{
  label: string;
  hint: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}> = ({ label, hint, checked, onChange }) => (
  <FormControlLabel
    sx={{ mt: 1, display: 'flex' }}
    control={<Switch checked={checked} onChange={(e) => onChange(e.target.checked)} />}
    label={
      <Typography variant="body2">
        {label}
        <Typography variant="caption" color="text.secondary" component="span" ml={1}>
          {hint}
        </Typography>
      </Typography>
    }
  />
);

export const PartySeatSwitches: React.FC<{ lobby: PartyLobbyController }> = ({ lobby }) => {
  const { t } = useTranslation();
  const me = lobby.players.find((p) => p.id === universalPartyManager.getMyPlayerId());
  if (!me) return null;
  return (
    <>
      {!me.spectator && (
        <LabelledSwitch
          label={t('party.help.accept')}
          hint={t('party.help.acceptHint')}
          checked={Boolean(me.helpers)}
          onChange={lobby.setAcceptHelp}
        />
      )}
      <LabelledSwitch
        label={t('party.watchOnly')}
        hint={t('party.watchOnlyHint')}
        checked={Boolean(me.spectator)}
        onChange={lobby.setWatching}
      />
    </>
  );
};
