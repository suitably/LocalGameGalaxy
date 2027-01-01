/**
 * How far everybody came on one timeline [ID: GAME-TUNETRACE-TOGETHER-END]
 */
import React, { useEffect, useState } from 'react';
import { Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { FinalRanking } from '../../../components/games/FinalRanking';
import { bestTogether, keepBestTogether } from '../logic/togetherBest';

interface TogetherEndProps {
  deckId: string;
  songs: number;
  lives: number;
  /** The buttons for the next game. */
  children: React.ReactNode;
}

export const TogetherEnd: React.FC<TogetherEndProps> = ({ deckId, songs, lives, children }) => {
  const { t } = useTranslation();
  /** The best result before this game. */
  const [before] = useState(() => bestTogether(deckId));
  useEffect(() => keepBestTogether(deckId, songs), [deckId, songs]);

  return (
    <FinalRanking title={t('games.tunetrace.together.done', { count: songs })} players={[]}>
      <Typography sx={{ mt: 1 }}>
        {before > 0 && songs > before
          ? t('games.tunetrace.together.new_best', { count: before })
          : t('games.tunetrace.together.best', { count: Math.max(before, songs) })}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ my: 1 }}>
        {t(`games.tunetrace.together.${lives > 0 ? 'ran_out' : 'no_lives'}`)}
      </Typography>
      {children}
    </FinalRanking>
  );
};
