/**
 * Every player's colour rows, ranked; with the words once the round is over
 * [ID: COMP-WORDLE-RACE-STANDINGS]
 */
import React from 'react';
import { Box, Paper, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { rankRace, type RacePlayerView, type RaceView } from '../../logic/wordleRace';
import { statusLabelKey, tileStyle } from '../tileStyles';

const PatternRows: React.FC<{ player: RacePlayerView }> = ({ player }) => {
  const { t } = useTranslation();
  return (
    <Stack gap={0.25}>
      {player.pattern.map((row, r) => (
        <Stack key={r} direction="row" gap={0.25}>
          {row.map((status, i) => (
            <Box
              key={i}
              role="img"
              aria-label={`${player.words?.[r]?.[i] ?? ''} ${t(statusLabelKey(status))}`.trim()}
              sx={{
                width: 22,
                height: 22,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '0.75rem',
                fontWeight: 800,
                borderRadius: 0.5,
                border: '2px solid',
                ...tileStyle(status),
              }}
            >
              {player.words?.[r]?.[i]}
            </Box>
          ))}
        </Stack>
      ))}
    </Stack>
  );
};

export const RaceStandings: React.FC<{ view: RaceView }> = ({ view }) => {
  const { t } = useTranslation();
  const over = view.phase === 'results';
  const players = over ? rankRace(view.players) : view.players;

  return (
    <Stack direction="row" flexWrap="wrap" justifyContent="center" gap={1.5}>
      {players.map((p) => (
        <Paper key={p.id} variant="outlined" sx={{ p: 1.5, borderRadius: 3, minWidth: 150 }}>
          <Typography fontWeight={800} textAlign="center">
            {p.name}
          </Typography>
          <Typography variant="body2" color="text.secondary" textAlign="center" mb={1}>
            {p.solvedMs !== null
              ? t('wordle.room.solved_in', {
                  count: p.guesses,
                  seconds: Math.round(p.solvedMs / 1000),
                })
              : over || p.done
                ? t('wordle.room.not_solved')
                : t('wordle.room.guessing')}
          </Typography>
          <Box sx={{ display: 'flex', justifyContent: 'center' }}>
            <PatternRows player={p} />
          </Box>
        </Paper>
      ))}
    </Stack>
  );
};
