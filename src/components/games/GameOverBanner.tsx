/**
 * Head of a winner / game-over block: optional trophy and the headline [ID: COMP-GAME-OVER-BANNER]
 *
 * Renders no container: every game keeps its own card, dialog or panel around it and passes
 * its winner line, role reveal or buttons as children.
 */
import React from 'react';
import { Typography, type TypographyProps } from '@mui/material';
import EmojiEventsIcon from '@mui/icons-material/EmojiEventsRounded';

interface GameOverBannerProps {
  title: React.ReactNode;
  /** Defaults: `variant="h5"`, weight 800. A given `sx` replaces the default weight. */
  titleProps?: Omit<TypographyProps, 'children'> & { component?: React.ElementType };
  /** Trophy above the title; `gap` is the spacing below it. Without it no trophy is shown. */
  trophy?: { size: number; color: string; gap?: number };
  children?: React.ReactNode;
}

export const GameOverBanner: React.FC<GameOverBannerProps> = ({
  title,
  titleProps,
  trophy,
  children,
}) => (
  <>
    {trophy && (
      <EmojiEventsIcon sx={{ fontSize: trophy.size, color: trophy.color, mb: trophy.gap ?? 1 }} />
    )}
    <Typography variant="h5" sx={{ fontWeight: 800 }} {...titleProps}>
      {title}
    </Typography>
    {children}
  </>
);
