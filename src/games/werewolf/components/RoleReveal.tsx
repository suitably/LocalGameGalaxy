import React, { useState } from 'react';
import { Box, Typography } from '@mui/material';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOffRounded';
import type { Player, RoleDefinition } from '../logic/types';
import { roleLabel } from '../logic/roleLabel';
import { useTranslation } from 'react-i18next';
import { RoleIcon } from './RoleIcon';
import { useScreenFocus } from '../../../components/Layout/useScreenFocus';
import { SecretRevealCard } from '../../../components/games/SecretRevealCard';

interface RoleRevealProps {
  players: Player[];
  customRoles: RoleDefinition[];
  onComplete: () => void;
}

export const RoleReveal: React.FC<RoleRevealProps> = ({ players, customRoles, onComplete }) => {
  const { t } = useTranslation();
  const [currentIndex, setCurrentIndex] = useState(0);
  useScreenFocus(currentIndex);
  const currentPlayer = players[currentIndex];
  const label = roleLabel(currentPlayer.role, customRoles, t);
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
          {label.name}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {label.description}
        </Typography>
      </SecretRevealCard>
    </Box>
  );
};
