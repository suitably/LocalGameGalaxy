import React from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { SecretRevealCard } from '../../../components/games/SecretRevealCard';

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
  const tone = isImposter ? 'error' : 'success';

  return (
    <Box sx={{ py: 5 }}>
      <SecretRevealCard
        title={t('games.imposter.handover.pass_to', { name: playerName })}
        revealLabel={t('games.werewolf.reveal_role')}
        confirmLabel={t('games.imposter.handover.understood')}
        confirmColor="inherit"
        onDone={onConfirmed}
        revealedSx={{ bgcolor: `${tone}.main`, color: `${tone}.contrastText` }}
      >
        {isImposter ? (
          <>
            <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
              {t('games.imposter.handover.you_are_imposter')}
            </Typography>
            <Typography variant="h6">
              {t('games.imposter.handover.imposter_hint', { hint })}
            </Typography>
          </>
        ) : (
          <>
            <Typography variant="h6">{t('games.imposter.handover.your_word')}</Typography>
            <Typography variant="h3" sx={{ fontWeight: 'bold' }}>
              {word}
            </Typography>
          </>
        )}
      </SecretRevealCard>
    </Box>
  );
};
