/**
 * One song to guess and its solution [ID: GAME-TUNETRACE-ROUND]
 */
import React from 'react';
import { Button, Card, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { Deck, Round } from '../logic/types';
import { SongPlayer } from './SongPlayer';

interface RoundViewProps {
  round: Round;
  decks: readonly Deck[];
  onReveal: () => void;
  /** Next song of the playlist, or the next card to scan. */
  onNext: () => void;
}

export const RoundView: React.FC<RoundViewProps> = ({ round, decks, onReveal, onNext }) => {
  const { t } = useTranslation();
  const { song, revealed } = round;

  return (
    <Stack spacing={2} sx={{ py: 2 }}>
      <Typography variant="h5" component="h2" align="center">
        {t('games.tunetrace.play.question')}
      </Typography>
      <SongPlayer key={song.youtubeId} song={song} decks={decks} revealed={revealed} />
      {revealed ? (
        <Card variant="outlined" sx={{ p: 2, textAlign: 'center' }} role="status">
          {song.year && (
            <Typography variant="h3" component="p" color="primary">
              {song.year}
            </Typography>
          )}
          <Typography variant="h6" component="p" sx={{ overflowWrap: 'anywhere' }}>
            {song.title}
          </Typography>
          <Typography sx={{ overflowWrap: 'anywhere' }}>{song.artist}</Typography>
          {song.artistType && (
            <Typography variant="body2" color="text.secondary">
              {song.artistType}
            </Typography>
          )}
        </Card>
      ) : (
        <Button variant="outlined" size="large" onClick={onReveal}>
          {t('games.tunetrace.play.reveal')}
        </Button>
      )}
      <Button variant={revealed ? 'contained' : 'text'} size="large" onClick={onNext}>
        {t(
          round.source === 'card' ? 'games.tunetrace.play.next_card' : 'games.tunetrace.play.next',
        )}
      </Button>
    </Stack>
  );
};
