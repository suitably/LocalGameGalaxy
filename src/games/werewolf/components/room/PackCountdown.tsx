/**
 * Seconds left for the wolves to agree (game device's clock) [ID: GAME-WEREWOLF-PACK-COUNTDOWN]
 */
import React from 'react';
import { Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useCountdownTo } from '../../../../hooks/useCountdownTo';

export const PackCountdown: React.FC<{ endsAt: number }> = ({ endsAt }) => {
  const { t } = useTranslation();
  const { secondsLeft: seconds } = useCountdownTo(endsAt, 1000);
  return (
    <Typography variant="body2" color="warning.main" gutterBottom role="timer">
      {t('games.werewolf.room.pack_time_left', { count: seconds })}
    </Typography>
  );
};
