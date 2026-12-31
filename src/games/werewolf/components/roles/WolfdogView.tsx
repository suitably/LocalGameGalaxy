import React from 'react';
import { Box, Typography, Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { RoleHeading } from '../RoleHeading';
import type { Player, NightAction } from '../../logic/types';

interface RoleViewProps {
  players: Player[];
  onAction: (action: NightAction) => void;
  onSkip: () => void;
  instruction?: string;
}

export const WolfdogView: React.FC<RoleViewProps> = ({ onAction, instruction }) => {
  const { t } = useTranslation();
  return (
    <Box textAlign="center" mt={4}>
      <RoleHeading role="WOLFDOG" />
      <Typography variant="body1" sx={{ mb: 3 }}>
        {instruction || t('games.werewolf.ui.wolfdog.instruction')}
      </Typography>
      <Box sx={{ display: 'flex', gap: 2, justifyContent: 'center' }}>
        <Button
          size="large"
          variant="contained"
          onClick={() => onAction({ type: 'CHOOSE_CAMP', camp: 'VILLAGER' })}
        >
          {t('games.werewolf.roles.VILLAGER')}
        </Button>
        <Button
          size="large"
          variant="contained"
          color="error"
          onClick={() => onAction({ type: 'CHOOSE_CAMP', camp: 'WEREWOLF' })}
        >
          {t('games.werewolf.roles.WEREWOLF')}
        </Button>
      </Box>
    </Box>
  );
};
