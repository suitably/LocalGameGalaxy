import React from 'react';
import {
  alpha,
  Box,
  Typography,
  IconButton,
  LinearProgress,
  Card,
  Badge,
  useTheme,
  Chip,
  Avatar,
} from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrowRounded';
import PauseIcon from '@mui/icons-material/PauseRounded';
import SkipNextIcon from '@mui/icons-material/SkipNextRounded';
import OpenInFullIcon from '@mui/icons-material/OpenInFullRounded';
import QueueMusicIcon from '@mui/icons-material/QueueMusicRounded';
import RestartAltIcon from '@mui/icons-material/RestartAltRounded';
import PlayCircleOutlineIcon from '@mui/icons-material/PlayCircleOutlineRounded';
import MusicNoteIcon from '@mui/icons-material/MusicNoteRounded';
import { useTranslation } from 'react-i18next';
import { MINI_PLAYER_OFFSET } from './miniPlayerLayout';
import { SAFE_BOTTOM } from '../../../lib/safeArea';
import type { SongMeta, Song } from '../db';
import { coverUrlOf } from '../logic/songStatus';
import { CONTROLLER_TARGET } from '../../../lib/touchTarget';
import { clickableProps } from '../../../lib/a11y';

interface MiniPlayerProps {
  song: SongMeta | Song | null;
  isPlaying: boolean;
  progress: number; // 0 to 100
  onTogglePlay: () => void;
  onNext: () => void;
  onMaximize: () => void;
  onShowQueue?: () => void;
  queueLength: number;
  isRestored?: boolean;
  /** Restored song only: start from the beginning instead of the saved position. */
  onRestart?: () => void;
  isClient?: boolean;
  canControlPlayback?: boolean;
}

export const MiniPlayer: React.FC<MiniPlayerProps> = ({
  song,
  isPlaying,
  progress,
  onTogglePlay,
  onNext,
  onMaximize,
  onShowQueue,
  queueLength,
  isRestored = false,
  onRestart,
  isClient = false,
  canControlPlayback = true,
}) => {
  const theme = useTheme();
  const { t } = useTranslation();
  // Phone client: primary playback buttons use the controller size (DESIGN.md §4).
  const primarySx = isClient ? { width: CONTROLLER_TARGET, height: CONTROLLER_TARGET } : {};

  return (
    <Card
      elevation={0}
      sx={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        height: MINI_PLAYER_OFFSET,
        pb: SAFE_BOTTOM,
        display: 'flex',
        alignItems: 'center',
        px: 2,
        bgcolor: (theme) => alpha(theme.palette.background.default, 0.95),
        borderTop: (theme) => `1px solid ${alpha(theme.palette.text.primary, 0.1)}`,
        // Above Melodiq's drawers (history, queue), below modals, dialogs and snackbars.
        zIndex: (theme) => theme.zIndex.drawer + 1,
        borderRadius: 0,
      }}
    >
      {/* Progress Bar moved to top edge */}
      <LinearProgress
        variant="determinate"
        value={progress}
        aria-label={t('common.a11y.progress')}
        sx={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 2,
          bgcolor: 'transparent',
          '& .MuiLinearProgress-bar': {
            bgcolor: theme.palette.secondary.main,
          },
        }}
      />

      {song && (
        <Avatar
          variant="rounded"
          src={coverUrlOf(song) ?? undefined}
          alt=""
          sx={{ width: 40, height: 40, mr: 1.5, flexShrink: 0 }}
        >
          <MusicNoteIcon fontSize="small" />
        </Avatar>
      )}

      {/* Song Info */}
      <Box
        sx={{ flexGrow: 1, overflow: 'hidden', mr: 2, cursor: song ? 'pointer' : 'default' }}
        {...(song && !isRestored ? clickableProps(onMaximize) : {})}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography variant="subtitle2" noWrap sx={{ fontWeight: 'bold', color: 'text.primary' }}>
            {song ? song.title : t('melodiq.no_song_playing')}
          </Typography>
          {isRestored && (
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
        <Typography variant="caption" color="text.secondary" noWrap>
          {song ? song.artist : t('melodiq.select_song_hint')}
        </Typography>
      </Box>

      {/* Controls */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        {canControlPlayback && (
          <>
            {isRestored && onRestart && (
              <IconButton
                onClick={(e) => {
                  e.stopPropagation();
                  onRestart();
                }}
                size="medium"
                sx={{ color: 'text.secondary' }}
                title={t('melodiq.restore_restart')}
                aria-label={t('melodiq.restore_restart')}
              >
                <RestartAltIcon />
              </IconButton>
            )}
            {isRestored ? (
              <IconButton
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePlay();
                }}
                size="medium"
                sx={{ color: theme.palette.secondary.main, ...primarySx }}
                title={t('melodiq.resume_song')}
                aria-label={t('common.a11y.play')}
              >
                <PlayCircleOutlineIcon />
              </IconButton>
            ) : (
              <IconButton
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePlay();
                }}
                size="medium"
                sx={{ color: 'text.primary', ...primarySx }}
                aria-label={isPlaying && song ? t('common.a11y.pause') : t('common.a11y.play')}
              >
                {isPlaying && song ? <PauseIcon /> : <PlayArrowIcon />}
              </IconButton>
            )}

            <IconButton
              onClick={(e) => {
                e.stopPropagation();
                onNext();
              }}
              size="medium"
              sx={{ color: 'text.primary', ...primarySx }}
              aria-label={t('common.a11y.next')}
            >
              <SkipNextIcon />
            </IconButton>
          </>
        )}

        {onShowQueue && (
          <IconButton
            onClick={(e) => {
              e.stopPropagation();
              onShowQueue();
            }}
            size="medium"
            sx={{ color: 'text.primary' }}
            aria-label={t('melodiq.queue')}
          >
            <Badge
              badgeContent={queueLength}
              color="primary"
              max={99}
              sx={{ '& .MuiBadge-badge': { fontSize: '0.75rem', minWidth: 16, height: 16 } }}
            >
              <QueueMusicIcon fontSize="small" />
            </Badge>
          </IconButton>
        )}

        <IconButton
          onClick={(e) => {
            e.stopPropagation();
            onMaximize();
          }}
          size="medium"
          sx={{ color: 'text.primary', ml: 1 }}
          disabled={!song}
          aria-label={t('common.a11y.expand')}
        >
          <OpenInFullIcon fontSize="small" />
        </IconButton>
      </Box>
    </Card>
  );
};
