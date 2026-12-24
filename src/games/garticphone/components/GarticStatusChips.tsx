import React from 'react';
import { Chip, Stack } from '@mui/material';
import BrushRoundedIcon from '@mui/icons-material/BrushRounded';
import PsychologyRoundedIcon from '@mui/icons-material/PsychologyRounded';
import CreateRoundedIcon from '@mui/icons-material/CreateRounded';
import { useTranslation } from 'react-i18next';
import type { GarticTask } from '../types';

interface GarticStatusChipsProps {
  playerName: string;
  /** This player's task in the round; null for who only watches or waits. */
  task: GarticTask | null;
  roundIndex: number;
  totalRounds: number;
}

/** Compact status row at the top of the game body while playing: who I am, round and task (all sizes). */
export const GarticStatusChips: React.FC<GarticStatusChipsProps> = ({
  playerName,
  task,
  roundIndex,
  totalRounds,
}) => {
  const { t } = useTranslation();

  const tasks = {
    prompt: { label: t('gartic.phasePrompt'), Icon: CreateRoundedIcon, color: 'secondary' },
    drawing: { label: t('gartic.phaseDrawing'), Icon: BrushRoundedIcon, color: 'primary' },
    guessing: { label: t('gartic.phaseGuessing'), Icon: PsychologyRoundedIcon, color: 'warning' },
  } as const;
  const shown = task && tasks[task];

  const chipSx = { fontWeight: 700, height: 24, fontSize: '0.75rem' };

  return (
    <Stack
      direction="row"
      gap={0.75}
      justifyContent="center"
      alignItems="center"
      flexWrap="wrap"
      sx={{ px: 1, py: 0.5, flexShrink: 0 }}
    >
      <Chip label={playerName || t('common.you')} color="secondary" size="small" sx={chipSx} />
      <Chip
        label={`${t('guessart.roundHeader', { round: roundIndex + 1 })} / ${totalRounds}`}
        size="small"
        variant="outlined"
        sx={chipSx}
      />
      {shown && (
        <Chip
          icon={<shown.Icon fontSize="small" />}
          label={shown.label}
          color={shown.color}
          size="small"
          sx={chipSx}
        />
      )}
    </Stack>
  );
};
