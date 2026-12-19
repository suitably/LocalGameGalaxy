/**
 * End of the round: the forgers name the confidant, or the table names a forger [ID: GAME-WHISPERWORD-ACCUSE]
 */
import React from 'react';
import { Box, Button, Paper, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { RoundEnd, WhisperwordPlayer } from '../logic/types';
import { accuseCandidates } from '../logic/whisperword';

interface AccuseViewProps {
  players: WhisperwordPlayer[];
  end: RoundEnd;
  onAccuse: (playerId: string) => void;
}

export const AccuseView: React.FC<AccuseViewProps> = ({ players, end, onAccuse }) => {
  const { t } = useTranslation();
  const solved = end === 'solved';
  const forgers = players.filter((p) => p.role === 'forger').map((p) => p.name);

  return (
    <Paper variant="outlined" sx={{ maxWidth: 'sm', mx: 'auto', p: 3, borderRadius: 3 }}>
      <Stack spacing={2} textAlign="center">
        <Typography variant="h5">{t(`games.whisperword.accuse.title_${end}`)}</Typography>
        <Typography color="text.secondary">
          {solved
            ? t('games.whisperword.accuse.find_confidant', {
                names: forgers.join(', '),
                count: forgers.length,
              })
            : t('games.whisperword.accuse.find_forger')}
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
          {accuseCandidates(players, solved).map((p) => (
            <Button
              key={p.id}
              variant="outlined"
              size="large"
              onClick={() => onAccuse(p.id)}
              sx={{ py: 2, textTransform: 'none' }}
            >
              {p.name}
            </Button>
          ))}
        </Box>
      </Stack>
    </Paper>
  );
};
