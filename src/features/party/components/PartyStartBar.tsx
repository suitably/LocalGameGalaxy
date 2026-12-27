/**
 * Host: choose a game, or start the chosen one; always in reach at the bottom [ID: COMP-PARTY-START-BAR]
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { StartGameBar } from '../../../components/games/StartGameBar';
import { EndGameDialog } from './EndGameDialog';
import type { PartyLobbyController } from '../hooks/usePartyLobbyController';

export const PartyStartBar: React.FC<{ lobby: PartyLobbyController }> = ({ lobby }) => {
  const { t } = useTranslation();
  const { amIHost, pendingLaunch, missesPlayers, minPlayers } = lobby;
  if (!amIHost) return null;
  return (
    <>
      {pendingLaunch ? (
        <StartGameBar
          label={t('party.pending_game_start')}
          onClick={lobby.startPendingGame}
          disabled={missesPlayers}
          hint={missesPlayers ? t('lobby.minPlayers', { min: minPlayers }) : undefined}
        />
      ) : (
        <StartGameBar label={t('party.chooseAndStart')} onClick={() => lobby.setPickerOpen(true)} />
      )}
      <EndGameDialog
        open={lobby.asksToReplaceGame}
        others={lobby.otherNames}
        message={t('party.confirmReplaceGame')}
        onCancel={lobby.cancelReplacement}
        onConfirm={lobby.confirmReplacement}
      />
    </>
  );
};
