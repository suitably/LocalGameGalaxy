/**
 * Number of werewolves, with the role info button [ID: GAME-WEREWOLF-COUNT-STEPPER]
 */
import React from 'react';
import { Box, IconButton, Typography } from '@mui/material';
import InfoIcon from '@mui/icons-material/InfoRounded';
import { useTranslation } from 'react-i18next';
import type { RoleDefinition } from '../../logic/types';
import { DEFAULT_ROLES } from '../../logic/defaultRoles';
import { NumberStepper } from '../../../../components/common/NumberStepper';
import { RoleIcon } from '../RoleIcon';

interface Props {
  value: number;
  playerCount: number;
  onChange: (update: (prev: number) => number) => void;
  onShowInfo: (role: RoleDefinition | null) => void;
}

export const WerewolfCountStepper: React.FC<Props> = ({
  value,
  playerCount,
  onChange,
  onShowInfo,
}) => {
  const { t } = useTranslation();
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', mb: 3, gap: 2 }}>
      <Typography
        variant="body1"
        sx={{ flexGrow: 1, display: 'flex', alignItems: 'center', gap: 0.5 }}
      >
        <RoleIcon icon="WEREWOLF" fontSize="1.25rem" /> {t('games.werewolf.ui.num_werewolves')}:
        <IconButton
          size="small"
          aria-label={t('games.werewolf.ui.role_info', 'Role info')}
          onClick={() => onShowInfo(DEFAULT_ROLES.find((r) => r.id === 'WEREWOLF') || null)}
          sx={{ ml: 0.5, p: 0.5, color: 'text.secondary', opacity: 0.5 }}
        >
          <InfoIcon fontSize="inherit" />
        </IconButton>
      </Typography>
      <NumberStepper
        variant="outlined"
        value={value}
        min={1}
        max={playerCount > 0 ? playerCount - 1 : undefined}
        onChange={(next) => onChange(() => next)}
      />
    </Box>
  );
};
