import React from 'react';
import { Box, Button, IconButton, Typography } from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrowRounded';
import PauseIcon from '@mui/icons-material/PauseRounded';
import SkipNextIcon from '@mui/icons-material/SkipNextRounded';
import { useTranslation } from 'react-i18next';
import type { BackgroundPlayer } from '../../context/backgroundPlayerCore';
import { TOUCH_TARGET } from '../../lib/touchTarget';

interface BackgroundPlayerPanelProps {
  player: BackgroundPlayer;
  /** Brings the playing game back on screen. */
  onOpen: () => void;
}

const controlSx = { width: TOUCH_TARGET, height: TOUCH_TARGET };

/** What a hidden game plays, with play/pause, next, its notice and the way back to it (#890). */
export const BackgroundPlayerPanel: React.FC<BackgroundPlayerPanelProps> = ({ player, onOpen }) => {
  const { t } = useTranslation();

  return (
    <>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, p: 1.5, pb: 1 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="subtitle1" noWrap sx={{ fontWeight: 600 }}>
            {player.title}
          </Typography>
          {player.subtitle && (
            <Typography variant="body2" color="text.secondary" noWrap>
              {player.subtitle}
            </Typography>
          )}
        </Box>
        <IconButton
          aria-label={player.isPlaying ? t('common.a11y.pause') : t('common.a11y.play')}
          onClick={player.onTogglePlay}
          sx={controlSx}
        >
          {player.isPlaying ? <PauseIcon /> : <PlayArrowIcon />}
        </IconButton>
        {player.onNext && (
          <IconButton aria-label={t('common.a11y.next')} onClick={player.onNext} sx={controlSx}>
            <SkipNextIcon />
          </IconButton>
        )}
      </Box>
      {/* Always mounted, so screen readers announce a notice that appears after "next" */}
      <Box role="status">
        {player.notice && (
          <Typography
            variant="body2"
            // `action.disabledBackground` is the bg.raised token: info messages (DESIGN.md §2.2)
            sx={{
              mx: 1.5,
              mb: 1,
              px: 1.5,
              py: 1,
              borderRadius: 1,
              bgcolor: 'action.disabledBackground',
            }}
          >
            {player.notice}
          </Typography>
        )}
      </Box>
      <Box sx={{ px: 1.5, pb: 1.5 }}>
        <Button fullWidth variant="outlined" sx={{ minHeight: TOUCH_TARGET }} onClick={onOpen}>
          {t('background_player.open', { name: player.source })}
        </Button>
      </Box>
    </>
  );
};
