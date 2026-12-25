import React, { useState } from 'react';
import { Box, Typography, Button } from '@mui/material';
import VisibilityIcon from '@mui/icons-material/VisibilityRounded';
import { useTranslation } from 'react-i18next';
import { PlayerSelectionView } from '../PlayerSelectionView';
import type { Player, NightAction } from '../../logic/types';
import { roleLabel } from '../../logic/roleLabel';
import type { RoleDefinition } from '../../logic/types';

interface RoleViewProps {
  players: Player[];
  customRoles: RoleDefinition[];
  onAction: (action: NightAction) => void;
  onSkip: () => void;
  instruction?: string;
}

export const SeerView: React.FC<RoleViewProps> = ({
  players,
  customRoles,
  onAction,
  onSkip,
  instruction,
}) => {
  const { t } = useTranslation();
  const [revealedPlayer, setRevealedPlayer] = useState<Player | null>(null);

  if (revealedPlayer) {
    const label = roleLabel(revealedPlayer.role, customRoles, t);
    return (
      <Box textAlign="center">
        <VisibilityIcon sx={{ fontSize: 80, color: 'primary.text', mb: 2 }} />
        <Typography variant="h4">{revealedPlayer.name}</Typography>
        <Box sx={{ mt: 2, p: 2, bgcolor: 'background.paper', borderRadius: 2 }}>
          <Typography variant="h6" color="primary">
            {label.name}
          </Typography>
          <Typography variant="body2">{label.description}</Typography>
        </Box>
        <Button
          sx={{ mt: 6 }}
          variant="contained"
          size="large"
          fullWidth
          onClick={() => onAction({ type: 'CHECK_ROLE', targetId: revealedPlayer.id })}
        >
          {t('common.next')}
        </Button>
      </Box>
    );
  }

  return (
    <PlayerSelectionView
      title={t('games.werewolf.roles.SEER')}
      icon={<VisibilityIcon sx={{ fontSize: 60 }} />}
      instruction={instruction || t('games.werewolf.ui.seer.instruction')}
      players={players.filter((p) => p.isAlive)}
      onSelect={(id) => setRevealedPlayer(players.find((p) => p.id === id) || null)}
      onSkip={onSkip}
      skipLabel={t('common.skip')}
      buttonColor="primary"
    />
  );
};
