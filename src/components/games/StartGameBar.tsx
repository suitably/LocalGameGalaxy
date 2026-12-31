import React, { useRef, type ReactNode } from 'react';
import { Box, Button, Typography } from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrowRounded';
import { transitionOf } from '../../lib/motion';
import { safeBottom } from '../../lib/safeArea';
import { inBarSx, useBarScrollPadding } from './useBarScrollPadding';
import { useContentBehindBar } from './useContentBehindBar';

export interface StartGameBarProps {
  label: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  /** Secondary text above the button, e.g. the minimum-player message while disabled. */
  hint?: ReactNode;
  icon?: ReactNode;
  color?: 'primary' | 'secondary';
  /** Keep the bar at the bottom of the scroll container (default). Needs a tall parent. */
  sticky?: boolean;
}

/**
 * Primary "start game" action of setup and lobby screens. Sticky by default so the
 * button stays reachable on phones when the player list pushes it below the fold. A shadow on
 * its upper edge says that the page goes on behind it, only while it does.
 */
export const StartGameBar: React.FC<StartGameBarProps> = ({
  label,
  onClick,
  disabled = false,
  hint,
  icon,
  color = 'primary',
  sticky = true,
}) => {
  const bar = useRef<HTMLDivElement>(null);
  const contentEnd = useRef<HTMLDivElement>(null);
  useBarScrollPadding(bar, sticky);
  const contentBehind = useContentBehindBar(bar, contentEnd, sticky);
  return (
    <>
      {sticky && <div ref={contentEnd} aria-hidden style={{ margin: 0 }} />}
      <Box
        ref={bar}
        data-testid="start-game-bar"
        sx={{
          mt: 2,
          ...(sticky && {
            position: 'sticky',
            bottom: 0,
            zIndex: 2,
            bgcolor: 'background.default',
            pt: 1.5,
            // MainLayout already pads the viewport safe area; the max() only matters if that changes.
            pb: safeBottom(8),
            // Scrollers with bottom padding stop the bar short of their edge; cover that strip.
            '&::after': {
              content: '""',
              position: 'absolute',
              left: 0,
              right: 0,
              top: '100%',
              height: 16,
              bgcolor: 'background.default',
              pointerEvents: 'none',
            },
            boxShadow: (theme) =>
              `0 -8px 8px -8px ${contentBehind ? theme.palette.divider : 'transparent'}`,
            transition: transitionOf(['box-shadow']),
          }),
        }}
      >
        {hint && (
          <Typography variant="body2" color="text.secondary" align="center" sx={{ mb: 1 }}>
            {hint}
          </Typography>
        )}
        <Button
          variant="contained"
          color={color}
          size="large"
          fullWidth
          startIcon={icon ?? <PlayArrowIcon />}
          disabled={disabled}
          onClick={onClick}
          sx={inBarSx}
        >
          {label}
        </Button>
      </Box>
    </>
  );
};
