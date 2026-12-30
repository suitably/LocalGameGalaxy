/**
 * WordleStatsModal.tsx - Statistics, Win/Loss Summary and Emoji Sharing
 */

import React from 'react';
import {
  alpha,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Box,
  Typography,
  LinearProgress,
  Stack,
  Alert,
} from '@mui/material';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded';
import { useTranslation } from 'react-i18next';
import { FORCED_COLORS } from '../../../lib/themeForcedColors';
import { useShareOrCopy } from '../../../modules/sharing/useShareOrCopy';
import { wordleEngine } from '../logic/wordleEngine';
import { displayedStreak } from '../logic/wordleSubmit';
import { getTodayDateKey } from '../logic/dailyKey';
import type { EvaluatedLetter, WordleGameMode, WordleStats } from '../logic/types';

interface WordleStatsModalProps {
  open: boolean;
  onClose: () => void;
  stats: WordleStats;
  gameStatus: 'playing' | 'won' | 'lost';
  targetWord: string;
  evaluations: EvaluatedLetter[][];
  mode: WordleGameMode;
  dateKey: string;
  onPlayAgain?: () => void;
}

export const WordleStatsModal: React.FC<WordleStatsModalProps> = ({
  open,
  onClose,
  stats,
  gameStatus,
  targetWord,
  evaluations,
  mode,
  dateKey,
  onPlayAgain,
}) => {
  const { t } = useTranslation();
  const { copied, share } = useShareOrCopy();

  const finished = gameStatus !== 'playing';
  // The daily puzzle has no next game: sharing the result is the main action there.
  const canPlayAgain = onPlayAgain !== undefined && mode !== 'daily';

  const winRate = stats.played > 0 ? Math.round((stats.wins / stats.played) * 100) : 0;
  const maxGuessCount = Math.max(1, ...Object.values(stats.guessDistribution));

  const handleShare = () =>
    share(
      'Word Guess Result',
      wordleEngine.generateShareGrid(evaluations, gameStatus === 'won', mode, dateKey),
    );

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ textAlign: 'center', fontWeight: 800, pb: 1 }}>
        {gameStatus === 'won'
          ? t('wordle.modal.title_won')
          : gameStatus === 'lost'
            ? t('wordle.modal.title_lost')
            : t('wordle.modal.title_stats')}
      </DialogTitle>

      <DialogContent sx={{ px: { xs: 2, sm: 3 } }}>
        {gameStatus !== 'playing' && (
          <Box
            sx={{
              textAlign: 'center',
              my: 1.5,
              p: 1.5,
              bgcolor: (theme) => alpha(theme.palette.text.primary, 0.05),
              borderRadius: 2,
            }}
          >
            <Typography variant="body2" color="text.secondary">
              {t('wordle.modal.target_was')}
            </Typography>
            <Typography
              variant="h5"
              sx={{ fontWeight: 800, color: 'secondary.main', letterSpacing: 2, mt: 0.5 }}
            >
              {targetWord}
            </Typography>
          </Box>
        )}

        {/* Top Numbers Grid */}
        <Stack direction="row" spacing={1} justifyContent="space-between" sx={{ my: 2 }}>
          <Box sx={{ textAlign: 'center', flex: 1 }}>
            <Typography variant="h4" sx={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
              {stats.played}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {t('wordle.stats.played')}
            </Typography>
          </Box>
          <Box sx={{ textAlign: 'center', flex: 1 }}>
            <Typography variant="h4" sx={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
              {winRate}%
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {t('wordle.stats.win_rate')}
            </Typography>
          </Box>
          <Box sx={{ textAlign: 'center', flex: 1 }}>
            <Typography variant="h4" sx={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
              {displayedStreak(stats, getTodayDateKey())}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {t('wordle.stats.current_streak')}
            </Typography>
          </Box>
          <Box sx={{ textAlign: 'center', flex: 1 }}>
            <Typography variant="h4" sx={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
              {stats.maxStreak}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {t('wordle.stats.max_streak')}
            </Typography>
          </Box>
        </Stack>

        {/* Guess Distribution Bars */}
        <Typography variant="subtitle2" sx={{ fontWeight: 700, mt: 3, mb: 1.5 }}>
          {t('wordle.stats.distribution')}
        </Typography>

        <Stack spacing={1}>
          {([1, 2, 3, 4, 5, 6] as const).map((num) => {
            const count = stats.guessDistribution[num] || 0;
            const percentage = (count / maxGuessCount) * 100;
            const isCurrentWinningRow =
              mode === 'daily' && gameStatus === 'won' && evaluations.length === num;

            return (
              <Box key={num} sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Typography variant="body2" sx={{ fontWeight: 700, width: 12 }}>
                  {num}
                </Typography>
                <Box sx={{ flex: 1, position: 'relative' }}>
                  <LinearProgress
                    variant="determinate"
                    value={Math.max(8, percentage)}
                    sx={{
                      height: 22,
                      borderRadius: 2,
                      bgcolor: (theme) => alpha(theme.palette.text.primary, 0.08),
                      '& .MuiLinearProgress-bar': {
                        bgcolor: isCurrentWinningRow ? 'success.main' : 'action.disabledBackground',
                        borderRadius: 2,
                      },
                      // Every bar has the same colour there.
                      ...(isCurrentWinningRow && { [FORCED_COLORS]: { outlineWidth: 3 } }),
                    }}
                  />
                  <Typography
                    variant="caption"
                    sx={{
                      position: 'absolute',
                      right: 8,
                      top: 2,
                      fontWeight: 800,
                      color: 'text.primary',
                    }}
                  >
                    {count}
                  </Typography>
                </Box>
              </Box>
            );
          })}
        </Stack>

        {copied && (
          <Alert severity="success" sx={{ mt: 2, py: 0.5 }}>
            {t('wordle.copied_to_clipboard')}
          </Alert>
        )}
      </DialogContent>

      {/* Direct children, primary last: on phones the theme stacks them with the primary on top */}
      <DialogActions sx={{ p: 2, gap: 1 }}>
        <Button onClick={onClose}>{t('common.close')}</Button>
        {finished && (
          <Button
            variant={canPlayAgain ? 'outlined' : 'contained'}
            startIcon={copied ? <CheckRoundedIcon /> : <ShareRoundedIcon />}
            onClick={handleShare}
          >
            {copied ? t('common.copied') : t('common.share')}
          </Button>
        )}
        {canPlayAgain && (
          <Button
            variant={finished ? 'contained' : 'outlined'}
            startIcon={<ReplayRoundedIcon />}
            onClick={() => {
              onClose();
              onPlayAgain();
            }}
          >
            {t('wordle.play_again')}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};
