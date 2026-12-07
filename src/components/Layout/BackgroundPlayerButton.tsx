import React, { useState } from 'react';
import { IconButton, Popover, Tooltip } from '@mui/material';
import GraphicEqIcon from '@mui/icons-material/GraphicEqRounded';
import MusicNoteIcon from '@mui/icons-material/MusicNoteRounded';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useBackgroundPlayer } from '../../context/backgroundPlayerCore';
import { BackgroundPlayerPanel } from './BackgroundPlayerPanel';

interface BackgroundPlayerButtonProps {
  iconSize: 'small' | 'medium';
}

/**
 * Header action for playback that goes on behind the page on screen (#890): one button, which
 * opens the title with play/pause, next and the way back to the game. Renders nothing while no
 * hidden game plays.
 */
export const BackgroundPlayerButton: React.FC<BackgroundPlayerButtonProps> = ({ iconSize }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const player = useBackgroundPlayer();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const close = () => setAnchorEl(null);

  if (!player) {
    // The song ended while the panel was open: forget the anchor, or the panel would reopen
    // on a button that is gone when the next song registers
    if (anchorEl) setAnchorEl(null);
    return null;
  }

  const labelKey = player.isPlaying
    ? 'background_player.button'
    : 'background_player.button_paused';
  const label = t(labelKey, { title: player.title });

  return (
    <>
      <Tooltip title={label}>
        <IconButton
          color={player.isPlaying ? 'primary' : 'inherit'}
          aria-label={label}
          aria-haspopup="dialog"
          onClick={(e) => setAnchorEl(e.currentTarget)}
          sx={{ ml: 0.5, p: 1.25 }}
        >
          {player.isPlaying ? (
            <GraphicEqIcon fontSize={iconSize} />
          ) : (
            <MusicNoteIcon fontSize={iconSize} />
          )}
        </IconButton>
      </Tooltip>
      <Popover
        open={Boolean(anchorEl)}
        anchorEl={anchorEl}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          paper: { 'aria-label': label, sx: { width: 320, maxWidth: 'calc(100vw - 32px)' } },
        }}
      >
        <BackgroundPlayerPanel
          player={player}
          onOpen={() => {
            close();
            navigate(player.path);
          }}
        />
      </Popover>
    </>
  );
};
