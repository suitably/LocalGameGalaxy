/**
 * Time left in a turn; stands still until the song plays [ID: GAME-TUNETRACE-TURN-CLOCK]
 */
import React, { useEffect } from 'react';
import { Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useCountdownTo } from '../../../hooks/useCountdownTo';
import { formatClock } from '../../../lib/utils/formatClock';

/** From here on the clock stands out. */
const HURRY_SECONDS = 10;

interface TurnClockProps {
  /** Length of a turn. */
  seconds: number;
  /** Epoch ms; null while the song has not played yet. */
  endsAt: number | null;
  onTimeUp: () => void;
}

export const TurnClock: React.FC<TurnClockProps> = ({ seconds, endsAt, onTimeUp }) => {
  const { t } = useTranslation();
  const { secondsLeft, done } = useCountdownTo(endsAt);
  useEffect(() => {
    if (done) onTimeUp();
  }, [done, onTimeUp]);
  const left = endsAt === null ? seconds : Math.min(secondsLeft, seconds);
  return (
    <Typography
      component="span"
      role="timer"
      aria-label={t('games.tunetrace.pace.left')}
      variant="h5"
      sx={{
        display: 'block',
        fontVariantNumeric: 'tabular-nums',
        color: left <= HURRY_SECONDS ? 'error.main' : 'text.primary',
      }}
    >
      {formatClock(left)}
    </Typography>
  );
};
