import React, { useState } from 'react';
import { alpha, Box, Typography, Button, Paper } from '@mui/material';
import { useTranslation } from 'react-i18next';
import PauseIcon from '@mui/icons-material/PauseRounded';
import PlayArrowIcon from '@mui/icons-material/PlayArrowRounded';
import StopIcon from '@mui/icons-material/StopRounded';
import { scoreText } from '../../../lib/themeTokens';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { usePausableCountdown, type CountdownClock } from '../../../hooks/usePausableCountdown';
import { formatClock } from '../../../lib/utils/formatClock';

interface GameTimerProps {
  timerLength: number; // in seconds
  /** Where the clock stands, e.g. after a reload. */
  clock: CountdownClock;
  onClock: (clock: CountdownClock) => void;
  onTimeUp: () => void;
  onEndEarly: () => void;
}

export const GameTimer: React.FC<GameTimerProps> = ({
  timerLength,
  clock,
  onClock,
  onTimeUp,
  onEndEarly,
}) => {
  const { t } = useTranslation();
  const {
    left: timeLeft,
    paused: isPaused,
    togglePaused,
  } = usePausableCountdown(timerLength, onTimeUp, { from: clock, onClock });
  const [showConfirm, setShowConfirm] = useState(false);

  return (
    <Box sx={{ maxWidth: 'sm', mx: 'auto', textAlign: 'center', py: 5 }}>
      <Paper
        sx={{
          p: 4,
          borderRadius: 3,
          bgcolor: (theme) => alpha(theme.palette.background.default, 0.7),
          border: (theme) => `1px solid ${alpha(theme.palette.text.primary, 0.1)}`,
          boxShadow: 0,
        }}
      >
        <Typography variant="h4" gutterBottom>
          {t('games.imposter.game.timer')}
        </Typography>
        <Typography
          variant="h1"
          component="div"
          sx={{
            ...scoreText,
            my: 4,
            fontWeight: 800,
            color: timeLeft < 30 ? 'error.main' : 'text.primary',
          }}
        >
          {formatClock(timeLeft)}
        </Typography>

        <Box sx={{ display: 'flex', justifyContent: 'center', gap: 2 }}>
          <Button
            variant="outlined"
            size="large"
            startIcon={isPaused ? <PlayArrowIcon /> : <PauseIcon />}
            onClick={togglePaused}
          >
            {isPaused ? t('games.imposter.game.resume') : t('games.imposter.game.pause')}
          </Button>
          <Button
            variant="contained"
            color="error"
            size="large"
            startIcon={<StopIcon />}
            onClick={() => setShowConfirm(true)}
          >
            {t('games.imposter.game.end_round')}
          </Button>
        </Box>
      </Paper>

      <ConfirmDialog
        open={showConfirm}
        title={t('games.imposter.game.end_round')}
        message={t('games.imposter.game.confirm_end')}
        confirmText={t('games.imposter.game.end_round_confirm')}
        confirmColor="error"
        onCancel={() => setShowConfirm(false)}
        onConfirm={() => {
          setShowConfirm(false);
          onEndEarly();
        }}
      />
    </Box>
  );
};
