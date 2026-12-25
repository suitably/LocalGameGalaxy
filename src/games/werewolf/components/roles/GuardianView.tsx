import React from 'react';
import { useTranslation } from 'react-i18next';
import { PlayerSelectionView } from '../PlayerSelectionView';
import { RoleHeroIcon } from '../RoleIcon';
import type { Player, NightAction } from '../../logic/types';

interface RoleViewProps {
  players: Player[];
  onAction: (action: NightAction) => void;
  onSkip: () => void;
  instruction?: string;
}

export const GuardianView: React.FC<RoleViewProps> = ({
  players,
  onAction,
  onSkip,
  instruction,
}) => {
  const { t } = useTranslation();
  return (
    <PlayerSelectionView
      title={t('games.werewolf.roles.GUARDIAN')}
      icon={<RoleHeroIcon role="GUARDIAN" />}
      instruction={instruction || t('games.werewolf.ui.guardian.instruction')}
      players={players.filter((p) => p.isAlive)}
      onSelect={(id) => onAction({ type: 'PROTECT', targetId: id })}
      onSkip={onSkip}
      skipLabel={t('common.skip')}
      buttonColor="primary"
    />
  );
};
