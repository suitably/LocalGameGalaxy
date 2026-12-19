/**
 * Discussion time left in a party room, from the host's end time [ID: COMP-IMPOSTER-ROOM-COUNTDOWN]
 *
 * Each device counts down against its own clock; a few seconds of clock skew between phones is
 * accepted. The host starts the vote when the time is up.
 */
import React, { useEffect } from 'react';
import { Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useCountdownTo } from '../../../../hooks/useCountdownTo';
import { formatClock } from '../../../../lib/utils/formatClock';

export const RoomCountdown: React.FC<{ endsAt: number; onTimeUp?: () => void }> = ({
  endsAt,
  onTimeUp,
}) => {
  const { t } = useTranslation();
  const { secondsLeft, done } = useCountdownTo(endsAt, 500);
  useEffect(() => {
    if (done) onTimeUp?.();
  }, [done, onTimeUp]);
  return (
    <Typography variant="h3" fontWeight={800} textAlign="center" sx={{ my: 2 }}>
      {!done ? formatClock(secondsLeft) : t('games.imposter.room.time_up')}
    </Typography>
  );
};
