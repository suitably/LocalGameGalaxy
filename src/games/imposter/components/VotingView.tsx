import React from 'react';
import { alpha, Box, Typography, Grid, Paper, Avatar } from '@mui/material';
import { useTranslation } from 'react-i18next';
import PersonIcon from '@mui/icons-material/PersonRounded';
import { transitionOf } from '../../../lib/motion';
import { clickableProps } from '../../../lib/a11y';
import { onHover } from '../../../lib/hover';

interface VotingViewProps {
  players: { id: string; name: string; isKicked?: boolean }[];
  onSelectPlayer: (id: string) => void;
}

export const VotingView: React.FC<VotingViewProps> = ({ players, onSelectPlayer }) => {
  const { t } = useTranslation();

  const alivePlayers = players.filter((p) => !p.isKicked);

  return (
    <Box sx={{ maxWidth: 'sm', mx: 'auto', textAlign: 'center', py: 5 }}>
      <Typography variant="h4" gutterBottom>
        {t('games.imposter.game.kick_title')}
      </Typography>
      <Grid container spacing={2} sx={{ mt: 3 }}>
        {alivePlayers.map((player) => (
          <Grid size={{ xs: 6 }} key={player.id}>
            <Paper
              elevation={0}
              sx={{
                p: 3,
                borderRadius: 3,
                bgcolor: (theme) => alpha(theme.palette.background.default, 0.7),
                border: (theme) => `1px solid ${alpha(theme.palette.text.primary, 0.1)}`,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                cursor: 'pointer',
                transition: transitionOf(
                  ['background-color', 'border-color', 'transform', 'box-shadow'],
                  'standard',
                ),
                ...onHover({
                  bgcolor: (theme) => alpha(theme.palette.success.main, 0.9),
                  transform: 'scale(1.05)',
                  boxShadow: 0,
                  borderColor: 'primary.main',
                }),
              }}
              {...clickableProps(() => onSelectPlayer(player.id))}
            >
              <Avatar sx={{ width: 56, height: 56, mb: 1, bgcolor: 'primary.main' }}>
                <PersonIcon />
              </Avatar>
              <Typography variant="h6">{player.name}</Typography>
            </Paper>
          </Grid>
        ))}
      </Grid>
    </Box>
  );
};
