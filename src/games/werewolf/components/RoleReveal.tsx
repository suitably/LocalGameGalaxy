import React, { useState } from 'react';
import { Box, Typography } from '@mui/material';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOffRounded';
import type { Player } from '../logic/types';
import { useTranslation } from 'react-i18next';
import { RoleIcon } from './RoleIcon';
import { SecretRevealCard } from '../../../components/games/SecretRevealCard';

interface RoleRevealProps {
  players: Player[];
  onComplete: () => void;
}

export const RoleReveal: React.FC<RoleRevealProps> = ({ players, onComplete }) => {
  const { t } = useTranslation();
  const [currentIndex, setCurrentIndex] = useState(0);
  const currentPlayer = players[currentIndex];
  const isLast = currentIndex >= players.length - 1;

  const handleNext = () => {
    if (isLast) onComplete();
    else setCurrentIndex(currentIndex + 1);
  };

  return (
    <Box mt={4}>
      <SecretRevealCard
        key={currentPlayer.id}
        title={t('games.werewolf.pass_device_instruction', { name: currentPlayer.name })}
        hiddenIcon={<RoleIcon icon="SECRET" fontSize={60} />}
        revealLabel={t('games.werewolf.reveal_role')}
        confirmLabel={isLast ? t('games.werewolf.start_night') : t('common.next')}
        confirmIcon={<VisibilityOffIcon />}
        onDone={handleNext}
      >
        <Typography variant="overline">{t('games.werewolf.role_reveal')}</Typography>
        <Typography variant="h4" color="secondary">
          {t(`games.werewolf.roles.${currentPlayer.role}`)}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t(`games.werewolf.role_descriptions.${currentPlayer.role}`)}
        </Typography>
      </SecretRevealCard>
    </Box>
  );
};
