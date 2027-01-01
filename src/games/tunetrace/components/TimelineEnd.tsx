/**
 * End of the game with timelines: who won, or how far all came together
 * [ID: GAME-TUNETRACE-TIMELINE-END]
 */
import React from 'react';
import { Button, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { FinalRanking } from '../../../components/games/FinalRanking';
import { isTargetReached, winners } from '../logic/timeline';
import type { FinishedTimeline } from '../logic/types';
import { ChipList } from './ChipList';
import { TogetherEnd } from './TogetherEnd';

interface TimelineEndProps {
  game: FinishedTimeline;
  deckId: string;
  onChips: (playerId: string, by: number) => void;
  onAgain: () => void;
  onSetup: () => void;
}

export const TimelineEnd: React.FC<TimelineEndProps> = ({
  game,
  deckId,
  onChips,
  onAgain,
  onSetup,
}) => {
  const { t, i18n } = useTranslation();
  const buttons = (
    <Stack spacing={1} sx={{ mt: 2 }}>
      <Button variant="contained" size="large" onClick={onAgain}>
        {t('games.tunetrace.timeline.again')}
      </Button>
      <Button onClick={onSetup}>{t('games.tunetrace.timeline.change')}</Button>
    </Stack>
  );
  if (game.mode === 'together')
    return (
      <Stack sx={{ py: 2 }}>
        <TogetherEnd deckId={deckId} songs={game.songs.length} lives={game.lives}>
          {buttons}
        </TogetherEnd>
      </Stack>
    );

  const { players, round, chips } = game;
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
        {chips && <ChipList players={players} held={chips.held} onChips={onChips} />}
        {buttons}
      </FinalRanking>
    </Stack>
  );
};
