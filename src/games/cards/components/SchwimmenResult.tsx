import React from 'react';
import { Button, Paper, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import EmojiEventsRoundedIcon from '@mui/icons-material/EmojiEventsRounded';
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded';
import { useTranslation } from 'react-i18next';
import type { SchwimmenOutcome } from '../logic/schwimmenEngine';

interface SchwimmenResultProps {
  outcome: NonNullable<SchwimmenOutcome>;
  onRestart: () => void;
}

/** End of a match: the last player standing, or a draw. */
export const SchwimmenResult: React.FC<SchwimmenResultProps> = ({ outcome, onRestart }) => {
  const { t } = useTranslation();
  const { piece } = useTheme().palette;
  const won = outcome.kind === 'won';

  return (
    <Paper
      elevation={0}
      sx={{
        p: 3,
        mt: 2,
        textAlign: 'center',
        bgcolor: 'background.paper',
        border: '2px solid',
        borderColor: won ? piece.yellow : 'divider',
        borderRadius: 5,
      }}
    >
      {won && <EmojiEventsRoundedIcon sx={{ fontSize: 64, color: piece.yellow, mb: 1 }} />}
      <Typography variant="h5" component="p" sx={{ fontWeight: 800 }}>
        {outcome.kind === 'won'
          ? `${outcome.winner.name} ${t('games.cards.has_won')}`
          : t('games.cards.schwimmen.draw_title')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 2 }}>
        {t(won ? 'games.cards.survived_all' : 'games.cards.schwimmen.draw_desc')}
      </Typography>
      <Button variant="contained" onClick={onRestart} startIcon={<ReplayRoundedIcon />}>
        {t('games.cards.play_again')}
      </Button>
    </Paper>
  );
};
