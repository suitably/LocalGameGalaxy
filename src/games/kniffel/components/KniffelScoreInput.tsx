import React from 'react';
import { Box, Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { kniffelBonusPoints, manualScores } from '../logic/kniffelScoring';
import type { KniffelCategory } from '../logic/types';

interface KniffelScoreInputProps {
  category: KniffelCategory;
  showDice: boolean;
  calculatedScore: number;
  /** Points of a further five of a kind under the rules (default: the house rules). */
  bonusPoints?: number;
  onConfirm: (score: number) => void;
  onCancel: () => void;
}

export const KniffelScoreInput: React.FC<KniffelScoreInputProps> = ({
  category,
  showDice,
  calculatedScore,
  bonusPoints = kniffelBonusPoints(),
  onConfirm,
  onCancel,
}) => {
  const { t } = useTranslation();

  const renderManualOptions = () => {
    // The bonus has one value, which the rules give; it is counted, not scored.
    if (category === 'kniffel_bonus')
      return (
        <Button variant="contained" onClick={() => onConfirm(bonusPoints)}>
          {bonusPoints}
        </Button>
      );
    const [strike, ...scores] = manualScores(category);
    // Upper section: every count of the face, none of them included.
    if (scores.length === 5)
      return [strike, ...scores].map((score) => (
        <Button key={score} variant="outlined" onClick={() => onConfirm(score)}>
          {score}
        </Button>
      ));
    if (scores.length === 1)
      return (
        <>
          <Button variant="contained" onClick={() => onConfirm(scores[0])}>
            {scores[0]}
          </Button>
          <Button variant="outlined" color="error" onClick={() => onConfirm(strike)}>
            {strike}
          </Button>
        </>
      );
    return (
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(48px, 1fr))',
          gap: 1,
          width: '100%',
          maxHeight: 300,
          overflowY: 'auto',
        }}
      >
        {scores.map((score) => (
          <Button
            key={score}
            variant="outlined"
            onClick={() => onConfirm(score)}
            sx={{ minWidth: 0, p: 0.5 }}
          >
            {score}
          </Button>
        ))}
        <Button
          variant="outlined"
          color="error"
          onClick={() => onConfirm(strike)}
          sx={{ gridColumn: '1 / -1' }}
        >
          {strike}
        </Button>
      </Box>
    );
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {showDice ? (
        <>
          {calculatedScore > 0 && (
            <Button
              variant="contained"
              color="primary"
              size="large"
              onClick={() => onConfirm(calculatedScore)}
            >
              {t('games.kniffel.score_points', { count: calculatedScore })}
            </Button>
          )}
          <Button variant="outlined" color="error" onClick={() => onConfirm(0)}>
            {t('games.kniffel.strike')}
          </Button>
        </>
      ) : (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, justifyContent: 'center' }}>
          {renderManualOptions()}
        </Box>
      )}
      <Button variant="text" onClick={onCancel} sx={{ mt: 1 }}>
        {t('common.cancel')}
      </Button>
    </Box>
  );
};
