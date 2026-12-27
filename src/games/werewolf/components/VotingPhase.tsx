import React from 'react';
import { Alert } from '@mui/material';
import type { Player } from '../logic/types';
import { useTranslation } from 'react-i18next';
import HowToVoteIcon from '@mui/icons-material/HowToVoteRounded';
import { PlayerSelectionView } from './PlayerSelectionView';

interface VotingPhaseProps {
  players: Player[];
  round: number;
  onVote: (playerId: string) => void;
  onSkipVote: () => void;
}

export const VotingPhase: React.FC<VotingPhaseProps> = ({ players, round, onVote, onSkipVote }) => {
  const { t } = useTranslation();

  const alivePlayers = players.filter((p) => p.isAlive);
  const cursed = alivePlayers.find((p) => p.powerState.isCursed);

  return (
    <PlayerSelectionView
      icon={<HowToVoteIcon sx={{ fontSize: 60, color: 'primary.text' }} />}
      title={t('games.werewolf.voting.title', { round })}
      instruction={t('games.werewolf.voting.select_player')}
      players={alivePlayers}
      onSelect={onVote}
      onSkip={onSkipVote}
      skipLabel={t('games.werewolf.voting.skip')}
      buttonColor="primary"
      extraContent={
        cursed && (
          <Alert severity="warning">
            {t('games.werewolf.voting.cursed', { name: cursed.name })}
          </Alert>
        )
      }
    />
  );
};
