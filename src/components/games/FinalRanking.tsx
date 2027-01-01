/**
 * End of a game played for points: headline and who won [ID: COMP-FINAL-RANKING]
 *
 * Stands above the score sheet and scrolls into view when it appears: whoever made the last entry
 * is often at the far end of the sheet. Not on paper, where the sheet needs the room.
 */
import React, { useEffect, useRef } from 'react';
import { Paper, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { getPrefersReducedMotion } from '../../hooks/usePrefersReducedMotion';
import { rankByScoreDesc } from '../../lib/utils/ranking';
import { GameOverBanner } from './GameOverBanner';
import { RankedPlayerList } from './RankedPlayerList';

interface FinalRankingProps {
  title: string;
  /** In any order. A single player sees the total only, no ranking. */
  players: { id: string; name: string; score: number; detail?: React.ReactNode }[];
  /** Under the ranking: the button for the next game. */
  children?: React.ReactNode;
}

export const FinalRanking: React.FC<FinalRankingProps> = ({ title, players, children }) => {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView?.({
      behavior: getPrefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  }, []);

  return (
    <Paper
      ref={ref}
      variant="outlined"
      sx={{
        width: '100%',
        maxWidth: 480,
        mx: 'auto',
        mb: 2,
        p: 2,
        textAlign: 'center',
        scrollMarginTop: 12,
        displayPrint: 'none',
      }}
    >
      <GameOverBanner trophy={{ size: 40, color: 'warning.main', gap: 0 }} title={title} />
      {players.length > 1 ? (
        <RankedPlayerList
          players={rankByScoreDesc(players, (p) => p.score).map(({ item, rank }) => ({
            ...item,
            rank,
          }))}
        />
      ) : (
        players.map((p) => (
          <Typography key={p.id} variant="h4" component="p" sx={{ my: 1, fontWeight: 800 }}>
            {t('common.points', { count: p.score })}
          </Typography>
        ))
      )}
      {children}
    </Paper>
  );
};
