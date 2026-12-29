/**
 * SudokuHeader.tsx - Difficulty Selector, Timer and Game Status Bar
 * (stats and rules live in the GlobalHeader, see useSudokuHeaderActions)
 */

import React from 'react';
import { alpha, Box, Typography, IconButton, Button, ButtonGroup, Stack } from '@mui/material';
import PauseCircleOutlineRoundedIcon from '@mui/icons-material/PauseCircleOutlineRounded';
import PlayCircleOutlineRoundedIcon from '@mui/icons-material/PlayCircleOutlineRounded';
import { useTranslation } from 'react-i18next';
import { HiddenStatus } from '../../../components/feedback/HiddenStatus';
import type { SudokuDifficulty } from '../logic/types';
import { scoreText } from '../../../lib/themeTokens';
import { formatClock } from '../../../lib/utils/formatClock';

interface SudokuHeaderProps {
  difficulty: SudokuDifficulty;
  onChangeDifficulty: (diff: SudokuDifficulty) => void;
  mistakes: number;
  maxMistakes: number;
  timeElapsed: number;
  isPaused: boolean;
  onTogglePause: () => void;
}

const formatTime = (seconds: number): string => formatClock(seconds, { padMinutes: true });

export const SudokuHeader: React.FC<SudokuHeaderProps> = ({
  difficulty,
  onChangeDifficulty,
  mistakes,
  maxMistakes,
  timeElapsed,
  isPaused,
  onTogglePause,
}) => {
  const { t } = useTranslation();

  const difficulties: { key: SudokuDifficulty; labelKey: string }[] = [
    { key: 'easy', labelKey: 'sudoku.difficulty.easy' },
    { key: 'medium', labelKey: 'sudoku.difficulty.medium' },
    { key: 'hard', labelKey: 'sudoku.difficulty.hard' },
    { key: 'expert', labelKey: 'sudoku.difficulty.expert' },
  ];

  return (
    <Box sx={{ width: '100%', maxWidth: { xs: 360, sm: 440, md: 480 }, mx: 'auto', mb: 1.5 }}>
      {/* Difficulty Selector */}
      <ButtonGroup size="small" variant="outlined" fullWidth sx={{ mb: 1.5 }}>
        {difficulties.map((d) => (
          <Button
            key={d.key}
            variant={difficulty === d.key ? 'contained' : 'outlined'}
            aria-pressed={difficulty === d.key}
            color="primary"
            onClick={() => onChangeDifficulty(d.key)}
            sx={{ fontWeight: 700, fontSize: { xs: '0.75rem', sm: '0.85rem' } }}
          >
            {t(d.labelKey)}
          </Button>
        ))}
      </ButtonGroup>

      <HiddenStatus>
        {mistakes > 0 && t('sudoku.wrong_announcement', { mistakes, max: maxMistakes })}
      </HiddenStatus>

      {/* Live Status Bar */}
      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="center"
        sx={{
          px: 1.5,
          py: 0.8,
          bgcolor: (theme) => alpha(theme.palette.text.primary, 0.04),
          borderRadius: 2,
          border: (theme) => `1px solid ${alpha(theme.palette.text.primary, 0.08)}`,
        }}
      >
        <Typography variant="body2" sx={{ fontWeight: 600, color: 'text.secondary' }}>
          {t('sudoku.mistakes')}:{' '}
          <Box
            component="span"
            sx={{ color: mistakes > 0 ? 'error.main' : 'text.primary', fontWeight: 800 }}
          >
            {mistakes}/{maxMistakes}
          </Box>
        </Typography>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
          <Typography variant="body2" sx={{ ...scoreText, fontWeight: 800, fontSize: '1.05rem' }}>
            {formatTime(timeElapsed)}
          </Typography>
          <IconButton
            size="small"
            onClick={onTogglePause}
            aria-label={isPaused ? t('common.a11y.play') : t('common.a11y.pause')}
          >
            {isPaused ? (
              <PlayCircleOutlineRoundedIcon color="primary" />
            ) : (
              <PauseCircleOutlineRoundedIcon />
            )}
          </IconButton>
        </Box>
      </Stack>
    </Box>
  );
};
