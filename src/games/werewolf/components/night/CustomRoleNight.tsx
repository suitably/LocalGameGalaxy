import React, { useState } from 'react';
import { Box, Button, Paper, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { NightAction, Player, Role, RoleDefinition } from '../../logic/types';
import { isAbilityUsedUp } from '../../logic/abilityUses';
import { getTargetCount } from '../../logic/abilityTargets';
import { getActiveAbilities } from '../../logic/nightRoles';
import { RoleIcon } from '../RoleIcon';
import { CustomAbilityView } from './CustomAbilityView';

interface CustomRoleNightProps {
  role: RoleDefinition;
  players: Player[];
  customRoles: RoleDefinition[];
  round: number;
  usedAbilities?: number[];
  onUsedAbilities: (used: number[]) => void;
  /** `ability`: position in `role.abilities`, given once per use. */
  onNightAction: (action: NightAction, role: Role, ability?: number) => void;
  onNext: () => void;
}

/** Generic night turn for custom (or overridden) roles with one or more abilities. */
export const CustomRoleNight: React.FC<CustomRoleNightProps> = ({
  role,
  players,
  customRoles,
  round,
  usedAbilities = [],
  onUsedAbilities,
  onNightAction,
  onNext,
}) => {
  const { t } = useTranslation();
  const [selectedAbilityIndex, setSelectedAbilityIndex] = useState<number | null>(null);

  const activeAbilities = getActiveAbilities(role, round);

  if (activeAbilities.length === 0) {
    return (
      <Box textAlign="center" mt={10}>
        <Button variant="outlined" onClick={onNext}>
          {t('common.skip')} {role.name}
        </Button>
      </Box>
    );
  }

  if (selectedAbilityIndex === null) {
    const isUsed = activeAbilities.map(
      (ability, idx) => usedAbilities.includes(idx) || isAbilityUsedUp(players, role, ability),
    );
    if (usedAbilities.length > 0 && !isUsed.includes(false)) {
      return (
        <Box textAlign="center" mt={10}>
          <Typography variant="h5" gutterBottom>
            {t('games.werewolf.narrator.finished_acting', { name: role.name })}
          </Typography>
          <Button variant="contained" color="primary" onClick={onNext}>
            {t('common.finish_turn')}
          </Button>
        </Box>
      );
    }

    return (
      <Box maxWidth="sm" mx="auto" textAlign="center" mt={4}>
        <Box sx={{ mb: 2, fontSize: '4rem' }}>
          <RoleIcon icon={role.icon} fontSize="inherit" />
        </Box>
        <Typography variant="h4" gutterBottom>
          {role.name}
        </Typography>
        <Typography variant="body1" color="text.secondary" gutterBottom>
          {role.description}
        </Typography>

        <Paper
          variant="outlined"
          sx={{ p: 4, mt: 3, display: 'flex', flexDirection: 'column', gap: 2 }}
        >
          <Typography variant="h6" gutterBottom>
            {t('games.werewolf.narrator.choose_ability')}
          </Typography>
          {activeAbilities.map((ability, idx) => (
            <Button
              key={idx}
              variant={isUsed[idx] ? 'outlined' : 'contained'}
              disabled={isUsed[idx]}
              onClick={() => setSelectedAbilityIndex(idx)}
              sx={{ py: 1.5 }}
            >
              {t('games.werewolf.ability_btn', {
                type: t(`games.werewolf.ui.editor.ability_types.${ability.type.toLowerCase()}`),
                count: getTargetCount(ability),
                status: isUsed[idx] ? ` - ${t('common.used')}` : '',
              })}
            </Button>
          ))}
        </Paper>
        <Button variant="outlined" color="primary" onClick={onNext} sx={{ mt: 3 }} fullWidth>
          {t('common.skip')} / {t('common.done')}
        </Button>
      </Box>
    );
  }

  const abilityIndex = selectedAbilityIndex;
  const ability = activeAbilities[abilityIndex];

  return (
    <CustomAbilityView
      role={role}
      ability={ability}
      players={players}
      customRoles={customRoles}
      onUse={(actions) => {
        const position = role.abilities.indexOf(ability);
        actions.forEach((action, idx) =>
          onNightAction(action, role.id, idx === 0 ? position : undefined),
        );
        onUsedAbilities([...usedAbilities, abilityIndex]);
        setSelectedAbilityIndex(null);
      }}
      onCancel={() => setSelectedAbilityIndex(null)}
    />
  );
};
