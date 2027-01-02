/**
 * Offers the game with timelines that a reload or a closed tab interrupted
 * [ID: GAME-TUNETRACE-SAVED-TIMELINE-CARD]
 */
import React, { useEffect, useState } from 'react';
import { Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { SavedRoundCard } from '../../../components/games/SavedRoundCard';
import { mixDecks } from '../logic/deckMix';
import { standing } from '../logic/resumeTurn';
import {
  decksOf,
  dropSavedTimeline,
  loadSavedTimeline,
  type SavedTimeline,
} from '../logic/savedTimeline';
import type { Deck } from '../logic/types';
import { TimelineScores } from './TimelineScores';
import { TogetherScore } from './TogetherScore';

interface SavedTimelineCardProps {
  decks: readonly Deck[];
  /** False while the playlists are read and when that failed: then a missing one is not gone. */
  isLoaded: boolean;
  onContinue: (decks: readonly Deck[], saved: SavedTimeline) => void;
  /** The saved game is given up; `decks` are its playlists. */
  onNewGame: (decks: readonly Deck[]) => void;
}

export const SavedTimelineCard: React.FC<SavedTimelineCardProps> = ({
  decks,
  isLoaded,
  onContinue,
  onNewGame,
}) => {
  const { t } = useTranslation();
  const [saved, setSaved] = useState(loadSavedTimeline);
  const [asking, setAsking] = useState(false);
  const own = saved && decksOf(saved, decks);
  const isGone = isLoaded && saved !== null && !own;
  useEffect(() => {
    if (isGone) dropSavedTimeline();
  }, [isGone]);
  if (!saved || !own) return null;

  const { table, playerId } = standing(saved.turn, mixDecks(own));
  const next = table.players.find(({ id }) => id === playerId);
  const lost = `games.tunetrace.${table.mode === 'together' ? 'together' : 'timeline'}.lost`;

  return (
    <>
      <SavedRoundCard
        title={t('games.tunetrace.timeline.saved')}
        hint={next && t('games.tunetrace.timeline.saved_next', { name: next.name })}
        newLabel={t('games.tunetrace.timeline.restart')}
        onContinue={() => onContinue(own, saved)}
        onNewRound={() => setAsking(true)}
      >
        {table.mode === 'versus' ? (
          <TimelineScores players={table.players} target={table.target} currentId={playerId} />
        ) : (
          <Stack spacing={1}>
            <Typography sx={{ overflowWrap: 'anywhere' }}>{saved.names.join(', ')}</Typography>
            <TogetherScore songs={table.songs.length} lives={table.lives} />
          </Stack>
        )}
      </SavedRoundCard>
      <ConfirmDialog
        open={asking}
        title={t('games.tunetrace.timeline.restart_title')}
        message={t(lost)}
        confirmText={t('games.tunetrace.timeline.restart')}
        confirmColor="error"
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          dropSavedTimeline();
          setSaved(null);
          onNewGame(own);
        }}
      />
    </>
  );
};
