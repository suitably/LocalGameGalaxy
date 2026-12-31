import React from 'react';
import { Box, Button, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useQueue } from '../../hooks/queueContext';
import { useIsAnySongStarting } from '../../hooks/startingSongStore';

interface AudioFailedActionsProps {
  onRetry: () => void;
  onExit: (forceHome?: boolean) => void;
}

const AudioFailedActions: React.FC<AudioFailedActionsProps> = ({ onRetry, onExit }) => {
  const { t } = useTranslation();
  const { queue } = useQueue();
  const isStarting = useIsAnySongStarting();
  const nextLabel =
    queue.length > 0
      ? t('melodiq.scoreboard_next_song', { title: queue[0].song.title })
      : t('melodiq.session.exit');
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 2 }}>
      <Button variant="contained" onClick={onRetry}>
        {t('melodiq.session.audio_retry')}
      </Button>
      {/* Like "continue" on the score board: plays the next queue entry, or leaves the song */}
      <Button
        variant="outlined"
        color="inherit"
        disabled={isStarting}
        onClick={() => onExit(false)}
      >
        {isStarting ? t('melodiq.song_starting') : nextLabel}
      </Button>
    </Box>
  );
};

/** Over the stage when the song's audio cannot be loaded or played; a TV gets no actions. */
export const AudioFailedNotice: React.FC<{ actions?: AudioFailedActionsProps }> = ({ actions }) => {
  const { t } = useTranslation();
  return (
    <Box
      role="alert"
      sx={{
        position: 'absolute',
        inset: 0,
        // Above the transport layer
        zIndex: 35,
        bgcolor: 'rgba(0,0,0,0.75)',
        color: 'common.white',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        gap: 3,
        p: 3,
      }}
    >
      <Typography variant={actions ? 'h6' : 'h4'} component="p">
        {t('melodiq.session.audio_failed')}
      </Typography>
      {actions && <AudioFailedActions {...actions} />}
    </Box>
  );
};
