import React from 'react';
import { alpha, Avatar, Box, Chip, Typography } from '@mui/material';
import MusicNoteIcon from '@mui/icons-material/MusicNoteRounded';
import { useTranslation } from 'react-i18next';
import type { SongMeta, Song } from '../db';
import { coverUrlOf } from '../logic/songStatus';
import { clickableProps } from '../../../lib/a11y';
import { StartingRing } from './StartingRing';

interface MiniPlayerSongProps {
  song: SongMeta | Song | null;
  /** The song is on its way: its cover carries the ring and there is nothing to open yet. */
  isStarting: boolean;
  isRestored: boolean;
  onMaximize: () => void;
}

/** Cover, title and second line of the mini player. */
export const MiniPlayerSong: React.FC<MiniPlayerSongProps> = ({
  song,
  isStarting,
  isRestored,
  onMaximize,
}) => {
  const { t } = useTranslation();
  const canOpen = song !== null && !isRestored && !isStarting;
  const secondLine = song ? song.artist : t('melodiq.select_song_hint');
  return (
    <>
      {song && (
        <Box sx={{ position: 'relative', borderRadius: 1, mr: 1.5, flexShrink: 0 }}>
          <Avatar
            variant="rounded"
            src={coverUrlOf(song) ?? undefined}
            alt=""
            sx={{ width: 40, height: 40 }}
          >
            <MusicNoteIcon fontSize="small" />
          </Avatar>
          <StartingRing songId={song.id} size={24} />
        </Box>
      )}

      <Box
        sx={{ flexGrow: 1, overflow: 'hidden', mr: 2, cursor: canOpen ? 'pointer' : 'default' }}
        {...(canOpen ? clickableProps(onMaximize) : {})}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography variant="subtitle2" noWrap sx={{ fontWeight: 'bold', color: 'text.primary' }}>
            {song ? song.title : t('melodiq.no_song_playing')}
          </Typography>
          {isRestored && !isStarting && (
            <Chip
              label={t('melodiq.paused')}
              size="small"
              sx={{
                height: 16,
                fontSize: '0.75rem',
                bgcolor: (theme) => alpha(theme.palette.text.primary, 0.12),
                color: 'text.secondary',
                flexShrink: 0,
              }}
            />
          )}
        </Box>
        <Typography
          variant="caption"
          component="div"
          color="text.secondary"
          noWrap
          aria-live="polite"
        >
          {isStarting ? t('melodiq.song_starting') : secondLine}
        </Typography>
      </Box>
    </>
  );
};
