import React from 'react';
import { alpha, Box, Typography } from '@mui/material';
import { ScoreDisplay, type ScoreDisplayHandle } from '../ScoreDisplay';
import { type PlayerRuntime } from '../hooks/PlayerRuntime';
import { TV_GUTTER_PX } from '../../../../lib/themeTv';

export interface SessionTopControlsProps {
  artist: string;
  title: string;
  uiScale?: number;
  tvLayout?: boolean;
  /** The GlobalHeader names the song above: only the scores stay here. */
  hasHeader?: boolean;
  scoreDisplayRef: React.RefObject<ScoreDisplayHandle | null>;
  visiblePlayers: PlayerRuntime[];
  progressLineRef: React.RefObject<HTMLDivElement | null>;
  isUIVisible?: boolean;
}

export const SessionTopControls: React.FC<SessionTopControlsProps> = ({
  artist,
  title,
  uiScale = 1.0,
  tvLayout = false,
  hasHeader = false,
  scoreDisplayRef,
  visiblePlayers,
  progressLineRef,
  isUIVisible = true,
}) => {
  const fade = { opacity: isUIVisible ? 1 : 0, transition: 'opacity 0.5s ease-in-out' };
  return (
    <>
      <Box
        sx={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          zIndex: 20,
          // TV: content stays inside the page gutter, clear of a cropped screen edge
          p: tvLayout ? `24px ${TV_GUTTER_PX}px` : { xs: 1, sm: 2 },
          display: 'flex',
          alignItems: 'center',
          justifyContent: hasHeader ? 'flex-end' : 'space-between',
          gap: 1,
          // Only the bar and title hide; the scores stay on the video.
          bgcolor: isUIVisible && !hasHeader ? 'rgba(0,0,0,0.5)' : 'transparent',
          pointerEvents: isUIVisible && !hasHeader ? 'auto' : 'none',
          transition: 'background-color 0.5s ease-in-out',
        }}
      >
        {/* TV: an empty left column keeps the title centred */}
        {tvLayout && <Box sx={{ flex: '1 1 0' }} />}
        {hasHeader ? null : tvLayout ? (
          // the TV theme scales the variant (x1.5, 20px floor); no hard-coded size (#554)
          <Typography variant="h5" noWrap sx={{ minWidth: 0, fontWeight: 600, ...fade }}>
            {artist} - {title}
          </Typography>
        ) : (
          // A screen without a header: one line each, so a long title never pushes the stage down.
          <Box sx={{ flex: 1, minWidth: 0, ...fade }}>
            <Typography variant="subtitle1" noWrap sx={{ fontWeight: 600, lineHeight: 1.3 }}>
              {title}
            </Typography>
            <Typography variant="body2" noWrap sx={{ color: 'text.secondary' }}>
              {artist}
            </Typography>
          </Box>
        )}
        <Box
          sx={{
            display: 'flex',
            gap: 4,
            pointerEvents: 'none',
            // TV: equal side columns keep the title centred
            ...(tvLayout ? { flex: '1 1 0', justifyContent: 'flex-end' } : { flexShrink: 0 }),
          }}
        >
          <ScoreDisplay
            ref={scoreDisplayRef}
            players={visiblePlayers.map((p) => ({
              id: p.config.id,
              name: p.config.name,
              hue: p.config.hue,
            }))}
            scale={uiScale}
          />
        </Box>
      </Box>

      <Box
        sx={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: 6,
          bgcolor: (theme) => alpha(theme.palette.text.primary, 0.2),
          zIndex: 100,
          pointerEvents: 'none',
        }}
      >
        <Box
          ref={progressLineRef}
          sx={{
            width: '100%',
            height: '100%',
            bgcolor: 'primary.main',
            // Not width: that repaints over the video every frame, which drops frames on a 4K clip
            transform: 'scaleX(0)',
            transformOrigin: 'left',
            transition: 'transform 0.1s linear',
          }}
        />
      </Box>
    </>
  );
};
