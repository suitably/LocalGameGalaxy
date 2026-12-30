import React, { useState } from 'react';
import { Box, Button, Paper, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { getAbilityActions, getTargetCount } from '../../logic/abilityTargets';
import { roleLabel } from '../../logic/roleLabel';
import type { Ability, NightAction, Player, RoleDefinition } from '../../logic/types';
import { inSameCamp } from '../../logic/utils';
import { PlayerSelectionView } from '../PlayerSelectionView';
import { RoleIcon } from '../RoleIcon';

interface CustomAbilityViewProps {
  role: RoleDefinition;
  ability: Ability;
  players: Player[];
  customRoles: RoleDefinition[];
  /** All actions of this one use. */
  onUse: (actions: NightAction[]) => void;
  onCancel: () => void;
}

/** One use of an ability of a custom role: choose the targets, see what it finds out, done. */
export const CustomAbilityView: React.FC<CustomAbilityViewProps> = ({
  role,
  ability,
  players,
  customRoles,
  onUse,
  onCancel,
}) => {
  const { t } = useTranslation();
  const [targets, setTargets] = useState<Player[]>([]);
  const { type } = ability;
  const targetCount = getTargetCount(ability);
  const typeKey = type.toLowerCase();
  const title = `${role.name} - ${t(`games.werewolf.ui.editor.ability_types.${typeKey}`)}`;
  const instruction =
    role.narratorText || t(`games.werewolf.ui.editor.ability_instruction_${typeKey}`);
  const self = players.find((p) => p.role === role.id && p.isAlive);

  const send = (chosen: Player[]) => {
    if (type === 'CHOOSE_CAMP') return;
    onUse(
      getAbilityActions(
        type,
        chosen.map((p) => p.id),
        self?.id ?? '',
      ),
    );
  };

  if (targetCount === 0) {
    const chooseCamp = (camp: 'VILLAGER' | 'WEREWOLF') => onUse([{ type: 'CHOOSE_CAMP', camp }]);
    return (
      <PlayerSelectionView
        icon={<RoleIcon icon={role.icon} fontSize="4rem" />}
        title={title}
        subtitle={role.description}
        instruction={type === 'PROTECT' ? t('games.werewolf.ui.editor.protect_self') : instruction}
        players={[]}
        onSelect={() => {}}
        onSkip={onCancel}
        skipLabel={t('common.back')}
        buttonColor="primary"
        extraContent={
          type === 'CHOOSE_CAMP' ? (
            <Box display="flex" flexWrap="wrap" justifyContent="center" gap={2}>
              <Button size="large" variant="contained" onClick={() => chooseCamp('VILLAGER')}>
                {t('games.werewolf.ui.editor.alignments.villager')}
              </Button>
              <Button
                size="large"
                variant="contained"
                color="error"
                onClick={() => chooseCamp('WEREWOLF')}
              >
                {t('games.werewolf.ui.editor.alignments.werewolf')}
              </Button>
            </Box>
          ) : (
            <Button size="large" variant="contained" onClick={() => send([])}>
              {t('common.confirm')}
            </Button>
          )
        }
      />
    );
  }

  const isComplete = targets.length === targetCount;
  if (isComplete && type === 'COMPARE_CAMPS') {
    const same = inSameCamp(targets[0], targets[1], customRoles);
    return (
      <AbilityResult role={role} title={title} onNext={() => send(targets)}>
        <Typography variant="h6">{targets.map((p) => p.name).join(' & ')}</Typography>
        <Typography variant="h4" color={same ? 'success.main' : 'error.main'}>
          {t(`games.werewolf.ui.detective.${same ? 'same_camp' : 'different_camps'}`)}
        </Typography>
      </AbilityResult>
    );
  }
  if (isComplete) {
    return (
      <AbilityResult role={role} title={title} onNext={() => send(targets)}>
        {targets.map((target) => {
          const label = roleLabel(target.role, customRoles, t);
          return (
            <Box key={target.id}>
              <Typography variant="h6">{target.name}</Typography>
              <Typography variant="h4" color="primary">
                {label.name}
              </Typography>
              <Typography variant="body2">{label.description}</Typography>
            </Box>
          );
        })}
      </AbilityResult>
    );
  }

  const handleSelect = (id: string) => {
    const chosen = [...targets, players.find((p) => p.id === id)!];
    const showsResult = type === 'CHECK_ROLE' || type === 'COMPARE_CAMPS' || type === 'STEAL_ROLE';
    if (chosen.length < targetCount || showsResult) setTargets(chosen);
    else send(chosen);
  };

  return (
    <PlayerSelectionView
      icon={<RoleIcon icon={role.icon} fontSize="4rem" />}
      title={title}
      subtitle={role.description}
      instruction={
        targetCount > 1
          ? `${instruction} (${t('common.target')} ${targets.length + 1}/${targetCount})`
          : instruction
      }
      players={players.filter((p) => p.isAlive && !targets.includes(p))}
      onSelect={handleSelect}
      onSkip={onCancel}
      skipLabel={t('common.skip')}
      buttonColor="primary"
    />
  );
};

/** What an ability found out, before the device goes back to the table. */
const AbilityResult: React.FC<{
  role: RoleDefinition;
  title: string;
  onNext: () => void;
  children: React.ReactNode;
}> = ({ role, title, onNext, children }) => {
  const { t } = useTranslation();
  return (
    <Box maxWidth="sm" mx="auto" textAlign="center" mt={4}>
      <Box sx={{ mb: 2 }}>
        <RoleIcon icon={role.icon} fontSize="4rem" />
      </Box>
      <Typography variant="h4" gutterBottom>
        {title}
      </Typography>
      <Paper sx={{ p: 3, my: 3, display: 'flex', flexDirection: 'column', gap: 2 }}>
        {children}
      </Paper>
      <Button variant="contained" size="large" fullWidth onClick={onNext}>
        {t('common.next')}
      </Button>
    </Box>
  );
};
