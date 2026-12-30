import React from 'react';
import { PlayerSelectionView } from './PlayerSelectionView';
import { roleLabel } from '../logic/roleLabel';
import type { Player, RoleDefinition } from '../logic/types';
import ActionIcon from '@mui/icons-material/GpsFixedRounded';
import { useTranslation } from 'react-i18next';

interface HunterShotViewProps {
  hunter: Player;
  players: Player[];
  /** What was changed in the role editor; the room game has none. */
  customRoles?: RoleDefinition[];
  onShot: (targetId: string) => void;
  /** Without it the hunter has to shoot. */
  onSkip?: () => void;
}

export const HunterShotView: React.FC<HunterShotViewProps> = ({
  hunter,
  players,
  customRoles = [],
  onShot,
  onSkip,
}) => {
  const { t } = useTranslation();
  // Only show players who are currently alive and not the hunter themselves
  const alivePlayers = players.filter((p) => p.isAlive === true && p.id !== hunter?.id);

  return (
    <PlayerSelectionView
      icon={<ActionIcon sx={{ fontSize: 60, color: 'error.main' }} />}
      title={roleLabel('HUNTER', customRoles, t).name}
      subtitle={t('games.werewolf.ui.hunter.shot_subtitle', { name: hunter.name })}
      instruction={t('games.werewolf.ui.hunter.instruction')}
      players={alivePlayers}
      onSelect={onShot}
      onSkip={onSkip}
      skipLabel={t('common.skip')}
      buttonColor="error"
    />
  );
};
