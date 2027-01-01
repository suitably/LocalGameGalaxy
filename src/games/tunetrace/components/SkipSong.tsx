/**
 * Another song for the same player, when nobody wants to guess this one or it does not play
 * [ID: GAME-TUNETRACE-SKIP-SONG]
 */
import React from 'react';
import { Button, Typography } from '@mui/material';
import SkipNextIcon from '@mui/icons-material/SkipNextRounded';
import { useTranslation } from 'react-i18next';
import { useNotify } from '../../../hooks/notifyContextCore';
import { canSkip } from '../logic/timeline';
import type { Deck, TimelineTurn } from '../logic/types';

interface SkipSongProps {
  turn: TimelineTurn;
  deck: Deck;
  /** The song cannot be played here: it can go at any time before the solution. */
  isSilent: boolean;
  onSkip: () => void;
}

export const SkipSong: React.FC<SkipSongProps> = ({ turn, deck, isSilent, onSkip }) => {
  const { t } = useTranslation();
  const notify = useNotify();
  // Once a gap is chosen, a song that plays stays: the others may already object.
  if (turn.phase === 'revealed' || (turn.phase === 'vetoing' && !isSilent)) return null;
  const isPossible = turn.phase === 'placing' && canSkip(turn, deck);

  return (
    <>
      <Button
        variant="outlined"
        startIcon={<SkipNextIcon />}
        disabled={!isSilent && !isPossible}
        onClick={() => {
          onSkip();
          // The next song looks the same until it plays.
          if (isPossible) notify(t('games.tunetrace.timeline.skipped'), 'info');
        }}
        sx={{ minHeight: 44 }}
      >
        {t('games.tunetrace.timeline.skip')}
      </Button>
      {!isSilent && !isPossible && (
        <Typography variant="body2" color="text.secondary" align="center">
          {t('games.tunetrace.timeline.skip_none')}
        </Typography>
      )}
    </>
  );
};
