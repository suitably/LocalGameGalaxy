/**
 * Own dice in a Knister party room: enter the sum of the real dice [ID: GAME-KNISTER-SUM-ENTRY]
 *
 * Any player taps the sum, which then counts for everybody (#2615). While somebody still has to
 * place it, "Change sum" brings the numbers back for a mistyped one.
 */
import React, { useState } from 'react';
import { Box, Button, Chip, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { isEnteredSum, type KnisterRoomState } from '../logic/knisterRoom';
import { KnisterNumberBar } from './KnisterNumberBar';

interface Props {
  state: KnisterRoomState;
  onSum: (sum: number) => void;
}

export const KnisterSumEntry: React.FC<Props> = ({ state, onSum }) => {
  const { t } = useTranslation();
  const { currentRoll: roll, rollCount } = state;
  // The round whose sum is being corrected; a new round closes the numbers again.
  const [changing, setChanging] = useState<number | null>(null);
  if (state.isGameOver) return null;

  if (!roll || changing === rollCount)
    return (
      <Box mb={1}>
        <KnisterNumberBar
          title={t(roll ? 'games.knister.room_fix_sum' : 'games.knister.room_enter_sum')}
          selectedNumber={roll?.sum ?? null}
          onSelectNumber={(sum) => {
            setChanging(null);
            // A tap on the number that is already on the table keeps it.
            if (sum !== null) onSum(sum);
          }}
        />
      </Box>
    );

  return (
    <Box display="flex" justifyContent="center" alignItems="center" gap={1.5} mb={1}>
      <Chip
        label={`${t('games.knister.round')}: ${rollCount}/25`}
        variant="outlined"
        size="small"
        sx={{ fontWeight: 800 }}
      />
      <Typography variant="h5" component="p" fontWeight={800} color="warning.main">
        {roll.sum}
      </Typography>
      {isEnteredSum(roll) && (
        <Button onClick={() => setChanging(rollCount)}>{t('games.knister.room_change_sum')}</Button>
      )}
    </Box>
  );
};
