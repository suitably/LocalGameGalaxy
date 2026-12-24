import React from 'react';
import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { SecretRevealCard } from '../../../components/games/SecretRevealCard';
import { SecretWord } from './SecretWord';

interface HandoverViewProps {
  playerName: string;
  isImposter: boolean;
  word: string;
  hint: string;
  onConfirmed: () => void;
}

export const HandoverView: React.FC<HandoverViewProps> = ({
  playerName,
  isImposter,
  word,
  hint,
  onConfirmed,
}) => {
  const { t } = useTranslation();

  return (
    <Box sx={{ py: 5 }}>
      <SecretRevealCard
        title={t('games.imposter.handover.pass_to', { name: playerName })}
        revealLabel={t('games.werewolf.reveal_role')}
        confirmLabel={t('games.imposter.handover.understood')}
        onDone={onConfirmed}
      >
        <SecretWord imposter={isImposter} clue={isImposter ? hint : word} />
      </SecretRevealCard>
    </Box>
  );
};
