/**
 * This device's own switches: let others play for me, only watch [ID: COMP-PARTY-SEAT-SWITCHES]
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { universalPartyManager } from '../../../modules/party';
import { SettingSwitch } from '../../../components/settings';
import type { PartyLobbyController } from '../hooks/usePartyLobbyController';

export const PartySeatSwitches: React.FC<{ lobby: PartyLobbyController }> = ({ lobby }) => {
  const { t } = useTranslation();
  const me = lobby.players.find((p) => p.id === universalPartyManager.getMyPlayerId());
  if (!me) return null;
  return (
    <>
      {!me.spectator && (
        <SettingSwitch
          label={t('party.help.accept')}
          description={t('party.help.acceptHint')}
          checked={Boolean(me.helpers)}
          onChange={lobby.setAcceptHelp}
        />
      )}
      <SettingSwitch
        label={t('party.watchOnly')}
        description={t('party.watchOnlyHint')}
        checked={Boolean(me.spectator)}
        onChange={lobby.setWatching}
      />
    </>
  );
};
