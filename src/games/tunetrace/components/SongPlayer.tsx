/**
 * The song's video, covered until the solution is shown, and the buttons to play it and to jump [ID: GAME-TUNETRACE-PLAYER]
 */
import React, { useEffect } from 'react';
import { Alert, Box, Button, IconButton, Link, Paper, Stack, Typography } from '@mui/material';
import Forward10Icon from '@mui/icons-material/Forward10Rounded';
import MusicNoteIcon from '@mui/icons-material/MusicNoteRounded';
import PauseIcon from '@mui/icons-material/PauseRounded';
import PlayArrowIcon from '@mui/icons-material/PlayArrowRounded';
import Replay10Icon from '@mui/icons-material/Replay10Rounded';
import { useTranslation } from 'react-i18next';
import { useSongVideo } from '../hooks/useSongVideo';
import type { PlayerStatus } from '../hooks/useSongPlayer';
import { JUMP_SECONDS } from '../logic/jump';
import type { Deck, Song } from '../logic/types';

interface SongPlayerProps {
  song: Song;
  /** Where to look for another video when the song's own is blocked. */
  decks: readonly Deck[];
  revealed: boolean;
  onCorrect: () => void;
  /** Until the solution is shown, only so many seconds from the start play; 0 for the whole song. */
  clipSeconds?: number;
  onStatus?: (status: PlayerStatus) => void;
  /** Below the play button, or below the notice that the song cannot be played here. */
  actions?: (isSilent: boolean) => React.ReactNode;
}

export const SongPlayer: React.FC<SongPlayerProps> = ({
  song,
  decks,
  revealed,
  onCorrect,
  clipSeconds = 0,
  onStatus,
  actions,
}) => {
  const { t } = useTranslation();
  const clip = revealed ? 0 : clipSeconds;
  const { containerRef, status, isStopped, toggle, jump } = useSongVideo(song, decks, clip);
  useEffect(() => onStatus?.(status), [status, onStatus]);
  const playing = status === 'playing';
  const isSilent = status === 'offline' || status === 'unavailable';

  return (
    <>
      <Paper
        variant="outlined"
        sx={{ position: 'relative', aspectRatio: '16 / 9', borderRadius: 3, overflow: 'hidden' }}
      >
        {/* The frame carries the song's title, so screen readers and the keyboard stay out too. */}
        <Box
          ref={containerRef}
          inert={!revealed}
          sx={{
            position: 'absolute',
            inset: 0,
            '& iframe': { width: '100%', height: '100%', border: 0 },
          }}
        />
        {!revealed && (
          <Box
            data-testid="song-cover"
            sx={{
              position: 'absolute',
              inset: 0,
              display: 'grid',
              placeItems: 'center',
              bgcolor: 'background.paper',
              color: playing ? 'primary.main' : 'text.disabled',
            }}
          >
            <MusicNoteIcon sx={{ fontSize: 96 }} />
          </Box>
        )}
      </Paper>
      {status === 'offline' && <Alert severity="error">{t('games.tunetrace.play.offline')}</Alert>}
      {status === 'unavailable' && (
        <Alert severity="warning">
          {t('games.tunetrace.play.unavailable')}{' '}
          <Link component="button" type="button" onClick={onCorrect} sx={{ font: 'inherit' }}>
            {t('games.tunetrace.play.correct')}
          </Link>
        </Alert>
      )}
      {isStopped && <Alert severity="info">{t('games.tunetrace.play.stopped')}</Alert>}
      {!isSilent && (
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <IconButton
            color="primary"
            aria-label={t('games.tunetrace.play.back', { seconds: JUMP_SECONDS })}
            disabled={status === 'loading'}
            onClick={() => jump(-JUMP_SECONDS)}
          >
            <Replay10Icon fontSize="large" />
          </IconButton>
          <Button
            variant="contained"
            size="large"
            startIcon={playing ? <PauseIcon /> : <PlayArrowIcon />}
            loading={status === 'loading'}
            loadingPosition="start"
            onClick={toggle}
            sx={{ flex: 1 }}
          >
            {t(playing ? 'games.tunetrace.play.pause' : 'games.tunetrace.play.play')}
          </Button>
          <IconButton
            color="primary"
            aria-label={t('games.tunetrace.play.forward', { seconds: JUMP_SECONDS })}
            disabled={status === 'loading'}
            onClick={() => jump(JUMP_SECONDS)}
          >
            <Forward10Icon fontSize="large" />
          </IconButton>
        </Stack>
      )}
      {!isSilent && clip > 0 && (
        <Typography variant="body2" color="text.secondary" align="center">
          {t('games.tunetrace.pace.clip_note', { seconds: clip })}
        </Typography>
      )}
      {actions?.(isSilent)}
    </>
  );
};
