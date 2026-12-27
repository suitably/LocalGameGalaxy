import React from 'react';
import { useTranslation } from 'react-i18next';
import { Typography } from '@mui/material';
import { PlayerSelectionView } from '../PlayerSelectionView';
import { RoleHeroIcon } from '../RoleIcon';
import type { Player, NightAction } from '../../logic/types';
import { lastNightsProtected } from '../../logic/guardian';

interface RoleViewProps {
  players: Player[];
  onAction: (action: NightAction) => void;
  onSkip: () => void;
  round: number;
  /** The Guardian's own. */
  powerState?: Player['powerState'];
  instruction?: string;
}

export const GuardianView: React.FC<RoleViewProps> = ({
  players,
  onAction,
  onSkip,
  round,
  powerState,
  instruction,
}) => {
  const { t } = useTranslation();
  const alive = players.filter((p) => p.isAlive);
  const blocked = alive.find((p) => p.id === lastNightsProtected(powerState, round));
  return (
    <PlayerSelectionView
      title={t('games.werewolf.roles.GUARDIAN')}
      icon={<RoleHeroIcon role="GUARDIAN" />}
      instruction={instruction || t('games.werewolf.ui.guardian.instruction')}
      players={alive.filter((p) => p !== blocked)}
      onSelect={(id) => onAction({ type: 'PROTECT', targetId: id })}
      onSkip={onSkip}
      skipLabel={t('common.skip')}
      buttonColor="primary"
      extraContent={
        blocked && (
          <Typography variant="body2" color="text.secondary">
            {t('games.werewolf.ui.guardian.not_again', { name: blocked.name })}
          </Typography>
        )
      }
    />
  );
};
