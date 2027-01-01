import React from 'react';
import { Box, Typography, IconButton, Chip } from '@mui/material';
import MusicNoteIcon from '@mui/icons-material/MusicNoteRounded';
import MoreVertIcon from '@mui/icons-material/MoreVertRounded';
import CloudDownloadIcon from '@mui/icons-material/CloudDownloadRounded';
import CheckCircleIcon from '@mui/icons-material/CheckCircleRounded';
import CircularProgress from '@mui/material/CircularProgress';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesomeRounded';
import { type SongCardSong } from './SongCard';
import { formatDuration } from '../utils';
import { useTranslation } from 'react-i18next';
import { SeparationFailedIcon } from './SeparationFailedIcon';
import { StartingRing } from './StartingRing';
import { RemoteOriginTag } from './RemoteOriginTag';
import { useSongCover } from '../hooks/useSongCover';
import { isOnThisDevice } from '../logic/localSongMeta';
import { aiJobKind, jobLabelKey, showsDownloadButton } from '../logic/songStatus';
import { clickableProps } from '../../../lib/a11y';
import { onHover } from '../../../lib/hover';
import { transitionOf } from '../../../lib/motion';

interface SongListItemProps {
  song: SongCardSong;
  onClick: () => void;
  onMenuClick?: (e: React.MouseEvent) => void;
  onActionClick?: (e: React.MouseEvent) => void;
  isDownloading?: boolean;
  isDownloaded?: boolean;
  downloadProgress?: number;
  hasActiveJob?: boolean;
  activeJobType?: string;
}

export const SongListItem: React.FC<SongListItemProps> = ({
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
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        p: 1,
        gap: 2,
        borderRadius: 2,
        cursor: 'pointer',
        transition: transitionOf(['background-color']),
        ...onHover({
          bgcolor: 'action.hover',
        }),
        '&:active': {
          bgcolor: 'action.selected',
        },
        opacity: isDownloading ? 0.6 : 1,
        pointerEvents: isDownloading ? 'none' : 'auto',
      }}
      {...(isDownloading ? {} : clickableProps(onClick))}
    >
      {/* Cover Art */}
      <Box
        sx={{
          width: 48,
          height: 48,
          position: 'relative',
          flexShrink: 0,
          bgcolor: 'action.selected',
          borderRadius: 2,
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={song.title}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          <MusicNoteIcon sx={{ fontSize: 24, opacity: 0.3 }} />
        )}
        <StartingRing songId={song.id} size={28} />
      </Box>

      {/* Song Details */}
      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        <Typography variant="body1" noWrap sx={{ fontWeight: 500 }}>
          {song.title}
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
          <SeparationFailedIcon
            failure={hasActiveJob ? undefined : song.separationFailure}
            sx={{ fontSize: 16 }}
          />
          <Typography variant="body2" color="text.secondary" noWrap sx={{ minWidth: 0 }}>
            {song.artist}
          </Typography>
          {song.origin && <RemoteOriginTag name={song.origin.name} />}
          {(song.duration || song.year) && (
            <Typography
              variant="caption"
              color="text.secondary"
              noWrap
              sx={{ display: { xs: 'inline', sm: 'none' }, opacity: 0.8, flexShrink: 0 }}
            >
              •{' '}
              {[song.year, song.duration ? formatDuration(song.duration) : null]
                .filter(Boolean)
                .join(' • ')}
            </Typography>
          )}
        </Box>
      </Box>

      {/* Metadata (Hidden on very small screens) */}
      <Box
        sx={{
          display: { xs: 'none', sm: 'flex' },
          alignItems: 'center',
          gap: 1.5,
          color: 'text.secondary',
        }}
      >
        {isOnThisDevice(song) && (
          <Typography
            variant="body2"
            sx={{
              bgcolor: 'primary.main',
              color: 'primary.contrastText',
              px: 1,
              borderRadius: 5,
              fontSize: '0.75rem',
            }}
          >
            {t('melodiq.local_song_badge')}
          </Typography>
        )}
        {song.duration && (
          <Typography variant="body2" sx={{ minWidth: 40, textAlign: 'right' }}>
            {formatDuration(song.duration)}
          </Typography>
        )}
        {song.year && (
          <Typography
            variant="body2"
            sx={{ bgcolor: 'action.selected', px: 1, borderRadius: 5, fontSize: '0.75rem' }}
          >
            {song.year}
          </Typography>
        )}
      </Box>

      {/* Download / AI Status */}
      {(isDownloading || hasActiveJob) && (
        <Box sx={{ display: 'flex', alignItems: 'center', ml: 2, mr: 1 }}>
          {hasActiveJob && aiJobKind(activeJobType) ? (
            <Chip
              icon={<AutoAwesomeIcon sx={{ fontSize: '1rem' }} />}
              label={`${downloadProgress !== undefined && downloadProgress > 0 ? `${downloadProgress}% ` : ''}${t(
                jobLabelKey(activeJobType),
              )}`}
              size="small"
              color="secondary"
              sx={{
                fontWeight: 'bold',
                fontSize: '0.75rem',
                height: 24,
                '& .MuiChip-icon': { color: 'secondary.contrastText' },
              }}
            />
          ) : (
            <CircularProgress
              variant={downloadProgress && downloadProgress > 0 ? 'determinate' : 'indeterminate'}
              value={downloadProgress || 0}
              size={24}
            />
          )}
        </Box>
      )}

      {/* Downloaded Icon */}
      {isDownloaded && !isDownloading && (
        <Box sx={{ display: 'flex', alignItems: 'center', ml: 2, color: 'success.main' }}>
          <CheckCircleIcon />
        </Box>
      )}

      {/* Cloud Icon for Online Search Items */}
      {onActionClick &&
        showsDownloadButton({
          isDownloading,
          isDownloaded,
          hasActiveJob,
          hasUsdbId: Boolean(song.usdbId),
          hasAction: true,
        }) && (
          <IconButton
            aria-label={t('common.a11y.download')}
            size="small"
            sx={{ ml: 1, color: 'primary.text' }}
            onClick={(e) => {
              e.stopPropagation();
              onActionClick(e);
            }}
          >
            <CloudDownloadIcon />
          </IconButton>
        )}

      {/* Menu Action (for touch devices mainly, or standard access) */}
      {onMenuClick && (
        <IconButton
          aria-label={t('melodiq.a11y.more_actions')}
          size="small"
          onClick={(e) => {
            e.stopPropagation();
            onMenuClick(e);
          }}
        >
          <MoreVertIcon fontSize="small" />
        </IconButton>
      )}
    </Box>
  );
};
