/**
 * End of a game with several sheets on one device: first the last roll, then the ranking
 * [ID: GAME-QWIXX-TABLE-END]
 */
import React from 'react';
import { Alert, Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { FinalRanking } from '../../../components/games/FinalRanking';
import type { useQwixxLocalTable } from '../useQwixxLocalTable';

export const QwixxTableEnd: React.FC<{ table: ReturnType<typeof useQwixxLocalTable> }> = ({
  table,
}) => {
  const { t } = useTranslation();
  if (!table.isOver) return null;
  if (!table.resultShown)
    return (
      <Alert severity="info" sx={{ mb: 1, displayPrint: 'none' }}>
        {t('games.qwixx.local_last_roll')}
      </Alert>
    );
  return (
    <FinalRanking
      title={t('games.qwixx.room_game_over')}
      players={table.scores.map(({ id, name, total }) => ({ id, name, score: total }))}
    >
      <Button variant="contained" color="primary" onClick={table.newGame} sx={{ mt: 1 }}>
        {t('games.qwixx.new_game')}
      </Button>
    </FinalRanking>
  );
};
