/**
 * One song to guess and its solution [ID: GAME-TUNETRACE-ROUND]
 */
import React, { useState } from 'react';
import { Button, Card, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { Deck, Round, Song } from '../logic/types';
import { CorrectionDialog } from './CorrectionDialog';
import { SongPlayer } from './SongPlayer';

interface RoundViewProps {
  round: Round;
  decks: readonly Deck[];
  /** Another dialog plays a video. */
  isSilent: boolean;
  onReveal: () => void;
  /** Next song of the playlist, or the next card to scan. */
  onNext: () => void;
  /** Keeps the corrected song, or with null what the list says. */
  onCorrect: (song: Song | null) => Promise<void>;
}

export const RoundView: React.FC<RoundViewProps> = ({
  round,
  decks,
  isSilent,
  onReveal,
  onNext,
  onCorrect,
}) => {
  const { t } = useTranslation();
  const { song, revealed } = round;
  const [correcting, setCorrecting] = useState(false);
  const openCorrection = () => {
    onReveal();
    setCorrecting(true);
  };

  return (
    <Stack spacing={2} sx={{ py: 2 }}>
      <Typography variant="h5" component="h2" align="center">
        {t('games.tunetrace.play.question')}
      </Typography>
      {/* Silent while another video is tried in a dialog. */}
      {!correcting && !isSilent && (
        <SongPlayer
          key={song.youtubeId}
          song={song}
          decks={decks}
          revealed={revealed}
          onCorrect={openCorrection}
        />
      )}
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
      {revealed && (
        <Button size="small" onClick={openCorrection}>
          {t('games.tunetrace.correct.title')}
        </Button>
      )}
      {correcting && (
        <CorrectionDialog
          song={song}
          decks={decks}
          onSave={onCorrect}
          onClose={() => setCorrecting(false)}
        />
      )}
    </Stack>
  );
};
