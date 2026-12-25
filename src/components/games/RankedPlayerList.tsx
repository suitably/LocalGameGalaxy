/**
 * Final ranking of a finished game, best player first [ID: COMP-RANKED-PLAYER-LIST]
 *
 * The caller sorts and places (`rankByScoreDesc`); slots carry the per-game visuals.
 */
import React from 'react';
import { Box, Paper, Typography, alpha } from '@mui/material';

interface RankedPlayerRowProps {
  name: React.ReactNode;
  score: React.ReactNode;
  /** Marks the winner's row. */
  highlighted?: boolean;
  /** `large`: full-page scoreboard (TV); `medium`: inside a dialog or card. */
  size?: 'medium' | 'large';
  /** Before the name: rank, trophy, avatar. */
  leading?: React.ReactNode;
  /** Under the name: score breakdown, badges. */
  detail?: React.ReactNode;
}

export const RankedPlayerRow: React.FC<RankedPlayerRowProps> = ({
  name,
  score,
  highlighted = false,
  size = 'medium',
  leading,
  detail,
}) => {
  const large = size === 'large';
  return (
    <Paper
      elevation={0}
      sx={{
        display: 'flex',
        alignItems: 'center',
        p: large ? { xs: 2, md: 3 } : 1.5,
        borderRadius: large ? 5 : 3,
        bgcolor: (theme) => {
          if (large) return theme.palette.background.paper;
          return highlighted
            ? alpha(theme.palette.primary.main, 0.12)
            : theme.palette.background.default;
        },
        border: 1,
        borderColor: highlighted ? 'primary.main' : 'divider',
        borderWidth: large && highlighted ? 2 : 1,
        overflow: 'hidden',
      }}
    >
      {leading}
      <Box sx={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
        {large ? (
          <Typography
            variant={highlighted ? 'h4' : 'h5'}
            noWrap
            sx={{ color: 'text.primary', mb: 0.5 }}
          >
            {name}
          </Typography>
        ) : (
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
            {name}
          </Typography>
        )}
        {detail}
      </Box>
      <Typography
        variant={large ? (highlighted ? 'h2' : 'h3') : 'h5'}
        sx={{
          flexShrink: 0,
          ml: 1,
          fontVariantNumeric: 'tabular-nums',
          // `primary.text`: the yellow of `primary.main` is unreadable on paper (#1397)
          color: highlighted ? 'primary.text' : 'text.primary',
          ...(!large && { fontWeight: 800 }),
        }}
      >
        {score}
      </Typography>
    </Paper>
  );
};

interface RankedPlayer {
  id: string;
  name: string;
  /** Place, 1 = winner; tied players share it. */
  rank: number;
  score: React.ReactNode;
  detail?: React.ReactNode;
}

/** Rows numbered by place, with everyone in first place highlighted. */
export const RankedPlayerList: React.FC<{ players: RankedPlayer[] }> = ({ players }) => (
  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, my: 1 }}>
    {players.map(({ id, name, rank, score, detail }) => (
      <RankedPlayerRow
        key={id}
        highlighted={rank === 1}
        name={
          <>
            {rank}. {name}
          </>
        }
        score={score}
        detail={detail}
      />
    ))}
  </Box>
);
