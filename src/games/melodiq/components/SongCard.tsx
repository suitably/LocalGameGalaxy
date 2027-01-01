import React from 'react';
import { Card, CardContent, Typography, Box, IconButton } from '@mui/material';
import MoreVertIcon from '@mui/icons-material/MoreVertRounded';
import MusicNoteIcon from '@mui/icons-material/MusicNoteRounded';
import { formatDuration } from '../utils';
import { useTranslation } from 'react-i18next';
import { SongCardCorner, SongCardProgress } from './SongCardStatus';
import { isOnThisDevice } from '../logic/localSongMeta';
import type { SeparationFailure } from '../logic/separationFailure';
import { SeparationFailedIcon } from './SeparationFailedIcon';
import { StartingRing } from './StartingRing';
import { RemoteOriginTag } from './RemoteOriginTag';
import { useSongCover } from '../hooks/useSongCover';
import { onHover } from '../../../lib/hover';
import { transitionOf } from '../../../lib/motion';

/** Fields of a library song or USDB search result that the card displays. */
export interface SongCardSong {
  id?: string | number;
  title: string;
  artist: string;
  duration?: number;
  year?: string | number;
  genre?: string;
  source?: string;
  usdbId?: number | string;
  hasCover?: boolean;
  cover?: unknown;
  coverThumbnail?: unknown;
  separationFailure?: SeparationFailure;
  /** Set for a song of another device. */
  origin?: { name: string };
}

interface SongCardProps {
  song: SongCardSong;
  onClick: () => void;
  /** Opens the song's action menu; none hides the button. */
  onMenuClick?: (e: React.MouseEvent) => void;
  onActionClick?: (e: React.MouseEvent) => void;
  isDownloading?: boolean;
  isDownloaded?: boolean;
  downloadProgress?: number;
  hasActiveJob?: boolean;
  activeJobType?: string;
}

const tagSx = { px: 0.5, borderRadius: 2, fontSize: '0.75rem' } as const;

/**
 * SongCard displays lightweight SongMeta for fast rendering.
 * Cover is loaded on-demand from the full Song table when visible.
 */
export const SongCard: React.FC<SongCardProps> = ({
  song,
  onClick,
  onMenuClick,
  onActionClick,
  isDownloading,
  isDownloaded,
  downloadProgress,
  hasActiveJob,
  activeJobType,
}) => {
  const { t } = useTranslation();

  const coverUrl = useSongCover(song);

  return (
    <Card
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        cursor: isDownloading ? 'default' : 'pointer',
        opacity: isDownloading ? 0.6 : 1,
        pointerEvents: isDownloading ? 'none' : 'auto',
        transition: transitionOf(['transform']),
        ...onHover(isDownloading ? {} : { transform: 'scale(1.02)' }),
        '&:focus': isDownloading
          ? {}
          : {
              outline: '3px solid',
              outlineColor: 'primary.main',
              outlineOffset: 2,
              transform: 'scale(1.05)',
              zIndex: 1,
            },
        position: 'relative',
      }}
      tabIndex={0}
      onClick={() => {
        if (!isDownloading) onClick();
      }}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          if (!isDownloading) onClick();
        }
      }}
    >
      <Box
        sx={{
          width: '100%',
          aspectRatio: '1 / 1',
          position: 'relative',
          bgcolor: 'action.hover',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={song.title}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          <MusicNoteIcon sx={{ fontSize: 40, opacity: 0.2 }} />
        )}
        <StartingRing songId={song.id} size={48} />
      </Box>
      {onMenuClick && (
        <IconButton
          aria-label={t('melodiq.a11y.more_actions')}
          size="small"
          sx={{
            position: 'absolute',
            top: 8,
            left: 8,
            zIndex: 2,
            bgcolor: 'action.disabledBackground',
            ...onHover({ bgcolor: 'action.selected' }, { bgcolor: 'action.disabledBackground' }),
          }}
          onClick={(e) => {
            e.stopPropagation();
            onMenuClick(e);
          }}
        >
          <MoreVertIcon fontSize="small" />
        </IconButton>
      )}
      <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
        <Typography
          variant="subtitle2"
          noWrap
          title={song.title}
          sx={{ fontWeight: 'bold', lineHeight: 1.2 }}
        >
          {song.title}
        </Typography>
        <Typography
          variant="caption"
          display="block"
          color="text.secondary"
          noWrap
          title={song.artist}
          sx={{ lineHeight: 1.2 }}
        >
          <SeparationFailedIcon
            failure={hasActiveJob ? undefined : song.separationFailure}
            sx={{ mr: 0.5 }}
          />
          {song.artist}
        </Typography>

        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 1 }}>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ fontSize: '0.75rem', fontVariantNumeric: 'tabular-nums' }}
          >
            {song.duration ? formatDuration(song.duration) : '0:00'}
          </Typography>
          <Box sx={{ display: 'flex', gap: 0.5 }}>
            {isOnThisDevice(song) && (
              <Typography
                variant="caption"
                sx={{ ...tagSx, bgcolor: 'primary.main', color: 'primary.contrastText' }}
              >
                {t('melodiq.local_song_badge')}
              </Typography>
            )}
            {song.origin && <RemoteOriginTag name={song.origin.name} />}
            {song.year && (
              <Typography variant="caption" sx={{ ...tagSx, bgcolor: 'action.selected' }}>
                {song.year}
              </Typography>
            )}
            {song.genre && (
              <Typography
                variant="caption"
                sx={{ ...tagSx, bgcolor: 'action.selected', maxWidth: 60 }}
                noWrap
                title={song.genre}
              >
                {song.genre}
              </Typography>
            )}
          </Box>
        </Box>
        <SongCardCorner
          hasUsdbId={Boolean(song.usdbId)}
          onActionClick={onActionClick}
          isDownloading={isDownloading}
          isDownloaded={isDownloaded}
          downloadProgress={downloadProgress}
          hasActiveJob={hasActiveJob}
          activeJobType={activeJobType}
        />
        {(isDownloading || hasActiveJob) && (
          <SongCardProgress
            isDownloading={isDownloading}
            downloadProgress={downloadProgress}
            activeJobType={activeJobType}
          />
        )}
      </CardContent>
    </Card>
  );
};
