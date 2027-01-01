/**
 * Who won the game with timelines [ID: GAME-TUNETRACE-TIMELINE-END]
 */
import React from 'react';
import { Button, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { FinalRanking } from '../../../components/games/FinalRanking';
import { isTargetReached, winners } from '../logic/timeline';
import type { FinishedTimeline } from '../logic/types';

interface TimelineEndProps {
  game: FinishedTimeline;
  onAgain: () => void;
  onSetup: () => void;
}

export const TimelineEnd: React.FC<TimelineEndProps> = ({ game, onAgain, onSetup }) => {
  const { t, i18n } = useTranslation();
  const { players, round } = game;
  const best = winners(players);
  const names = new Intl.ListFormat(i18n.language).format(best.map(({ name }) => name));
  const title =
    players.length > 1
      ? t('games.tunetrace.timeline.won', { count: best.length, names })
      : t('games.tunetrace.timeline.solo_done', { count: round });

  return (
    <Stack sx={{ py: 2 }}>
      <FinalRanking
        title={title}
        players={players.map(({ id, name, members, songs }) => ({
          id,
          name,
          score: songs.length,
          detail: members && (
            <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
              {members.join(', ')}
            </Typography>
          ),
        }))}
      >
        {!isTargetReached(game) && (
          <Typography variant="body2" color="text.secondary" sx={{ my: 1 }}>
            {t('games.tunetrace.timeline.ran_out')}
          </Typography>
        )}
        <Stack spacing={1} sx={{ mt: 2 }}>
          <Button variant="contained" size="large" onClick={onAgain}>
            {t('games.tunetrace.timeline.again')}
          </Button>
          <Button onClick={onSetup}>{t('games.tunetrace.timeline.change')}</Button>
        </Stack>
      </FinalRanking>
    </Stack>
  );
};
