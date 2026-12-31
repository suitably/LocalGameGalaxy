import React, { useId } from 'react';
import {
  Box,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  TextField,
  Typography,
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/DeleteRounded';
import { useTranslation } from 'react-i18next';
import { getTargetCount, hasFixedTargetCount } from '../../logic/abilityTargets';
import type { Ability, NightAction } from '../../logic/types';

const ABILITY_TYPES: { value: NightAction['type']; key: string; fallback: string }[] = [
  { value: 'KILL', key: 'kill', fallback: 'Kill' },
  { value: 'HEAL', key: 'heal', fallback: 'Heal' },
  { value: 'PROTECT', key: 'protect', fallback: 'Protect' },
  { value: 'INFECT', key: 'infect', fallback: 'Infect' },
  { value: 'CHECK_ROLE', key: 'check_role', fallback: 'Check Role' },
  { value: 'COMPARE_CAMPS', key: 'compare_camps', fallback: 'Compare Camps' },
  { value: 'LINK_LOVERS', key: 'link_lovers', fallback: 'Link Lovers' },
  { value: 'GIVE_EGG', key: 'give_egg', fallback: 'Give Item' },
  { value: 'CHOOSE_CAMP', key: 'choose_camp', fallback: 'Choose Camp' },
  { value: 'STEAL_ROLE', key: 'steal_role', fallback: 'Steal Role' },
];

/** Offered only where an edited built-in role has them already. */
const BUILT_IN_TYPES: typeof ABILITY_TYPES = [
  { value: 'OIL', key: 'oil', fallback: 'Pour Oil' },
  { value: 'BURN', key: 'burn', fallback: 'Burn' },
  { value: 'CURSE', key: 'curse', fallback: 'Curse' },
  { value: 'SLEEP', key: 'sleep', fallback: 'Sleep Over' },
  { value: 'PEEK', key: 'peek', fallback: 'Peek' },
];

const TIMINGS: { value: Ability['timing']; key: string; fallback: string }[] = [
  { value: 'EVERY_NIGHT', key: 'every_night', fallback: 'Every Night' },
  { value: 'FIRST_NIGHT', key: 'first_night', fallback: 'First Night Only' },
  { value: 'ROUND_NUMBER', key: 'round_number', fallback: 'Specific Round' },
];

interface AbilityEditorProps {
  ability: Ability;
  index: number;
  onChange: (updates: Partial<Ability>) => void;
  onRemove: () => void;
}

export const AbilityEditor: React.FC<AbilityEditorProps> = ({
  ability,
  index,
  onChange,
  onRemove,
}) => {
  const { t } = useTranslation();
  const typeLabelId = useId();
  const timingLabelId = useId();
  const typeLabel = t('games.werewolf.ui.editor.ability_type');
  const minTargets = ability.type === 'PROTECT' ? 0 : 1;
  const timingLabel = t('games.werewolf.ui.editor.timing');

  const types = [...ABILITY_TYPES, ...BUILT_IN_TYPES.filter((o) => o.value === ability.type)];

  return (
    <Paper variant="outlined" sx={{ p: 2, bgcolor: 'background.default' }}>
      <Box display="flex" flexDirection="column" gap={2}>
        <Box display="flex" justifyContent="space-between" alignItems="center">
          <Typography variant="caption">#{index + 1}</Typography>
          <IconButton size="small" onClick={onRemove} aria-label={t('common.delete')}>
            <DeleteIcon fontSize="small" />
          </IconButton>
        </Box>
        <FormControl fullWidth size="small">
          <InputLabel id={typeLabelId}>{typeLabel}</InputLabel>
          <Select
            labelId={typeLabelId}
            value={ability.type}
            label={typeLabel}
            onChange={(e) => onChange({ type: e.target.value as NightAction['type'] })}
          >
            {types.map((o) => (
              <MenuItem key={o.value} value={o.value}>
                {t(`games.werewolf.ui.editor.ability_types.${o.key}`, o.fallback)}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <Box display="flex" gap={2}>
          <FormControl fullWidth size="small">
            <InputLabel id={timingLabelId}>{timingLabel}</InputLabel>
            <Select
              labelId={timingLabelId}
              value={ability.timing}
              label={timingLabel}
              onChange={(e) => onChange({ timing: e.target.value as Ability['timing'] })}
            >
              {TIMINGS.map((o) => (
                <MenuItem key={o.value} value={o.value}>
                  {t(`games.werewolf.ui.editor.timing_options.${o.key}`, o.fallback)}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            label={t('games.werewolf.editor.targets')}
            type="number"
            size="small"
            value={getTargetCount(ability)}
            disabled={hasFixedTargetCount(ability.type)}
            slotProps={{ htmlInput: { min: minTargets } }}
            helperText={minTargets === 0 ? t('games.werewolf.ui.editor.targets_self') : undefined}
            onChange={(e) => {
              const count = parseInt(e.target.value);
              onChange({ targetCount: Number.isNaN(count) ? 1 : Math.max(count, minTargets) });
            }}
            sx={{ width: 100 }}
          />
        </Box>
        <TextField
          label={t('games.werewolf.ui.editor.uses_per_game')}
          helperText={t('games.werewolf.ui.editor.uses_per_game_hint')}
          type="number"
          size="small"
          fullWidth
          value={ability.usesPerGame ?? ''}
          slotProps={{ htmlInput: { min: 1 }, inputLabel: { shrink: true } }}
          onChange={(e) => {
            const uses = parseInt(e.target.value);
            onChange({ usesPerGame: Number.isNaN(uses) ? undefined : Math.max(uses, 1) });
          }}
        />
      </Box>
    </Paper>
  );
};
