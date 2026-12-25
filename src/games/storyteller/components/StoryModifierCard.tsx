import React from 'react';
import {
  Box,
  Card,
  CardContent,
  Checkbox,
  FormControlLabel,
  MenuItem,
  Select,
  Stack,
  Typography,
} from '@mui/material';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import { useTranslation } from 'react-i18next';
import type { StoryModifierSettings } from '../types';
import { SETUP_CARD_PADDING } from '../../../modules/player-management';

interface StoryModifierCardProps {
  modifiers: StoryModifierSettings;
  onUpdateModifier: <K extends keyof StoryModifierSettings>(
    key: K,
    patch: Partial<StoryModifierSettings[K]>,
  ) => void;
}

interface ModifierOptionProps {
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  action?: React.ReactNode;
}

const TIME_LIMITS = [30, 45, 60, 90] as const;

const ModifierOption: React.FC<ModifierOptionProps> = ({
  title,
  description,
  checked,
  onChange,
  action,
}) => (
  <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'action.hover' }}>
    <Stack direction="row" justifyContent="space-between" alignItems="center">
      <FormControlLabel
        control={
          <Checkbox
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            sx={{ color: 'piece.pink', '&.Mui-checked': { color: 'piece.pink' } }}
          />
        }
        label={<Typography fontWeight={700}>{title}</Typography>}
      />
      {action}
    </Stack>
    <Typography variant="caption" display="block" sx={{ color: 'text.secondary', ml: 4 }}>
      {description}
    </Typography>
  </Box>
);

export const StoryModifierCard: React.FC<StoryModifierCardProps> = ({
  modifiers,
  onUpdateModifier,
}) => {
  const { t } = useTranslation();

  return (
    <Card variant="outlined">
      <CardContent sx={{ p: SETUP_CARD_PADDING }}>
        {/* The icon trails, so the title starts where the titles of the cards above do. */}
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
          <Typography variant="h6">{t('storyteller.modifiersTitle')}</Typography>
          <TuneRoundedIcon sx={{ color: 'piece.pink' }} />
        </Stack>

        <Stack spacing={2}>
          <ModifierOption
            title={t('storyteller.modBlindTitle')}
            description={t('storyteller.modBlindDesc')}
            checked={modifiers.blindMode.enabled}
            onChange={(enabled) => onUpdateModifier('blindMode', { enabled })}
          />
          <ModifierOption
            title={t('storyteller.modTimeTitle')}
            description={t('storyteller.modTimeDesc')}
            checked={modifiers.timeAttack.enabled}
            onChange={(enabled) => onUpdateModifier('timeAttack', { enabled })}
            action={
              modifiers.timeAttack.enabled && (
                <Select
                  size="small"
                  value={modifiers.timeAttack.timeLimitSeconds}
                  onChange={(e) =>
                    onUpdateModifier('timeAttack', { timeLimitSeconds: Number(e.target.value) })
                  }
                  sx={{ height: 32, fontSize: '0.8rem' }}
                >
                  {TIME_LIMITS.map((s) => (
                    <MenuItem key={s} value={s}>
                      {s}s
                    </MenuItem>
                  ))}
                </Select>
              )
            }
          />
          <ModifierOption
            title={t('storyteller.modRouletteTitle')}
            description={t('storyteller.modRouletteDesc')}
            checked={modifiers.wordRoulette.enabled}
            onChange={(enabled) => onUpdateModifier('wordRoulette', { enabled })}
          />
        </Stack>
      </CardContent>
    </Card>
  );
};
