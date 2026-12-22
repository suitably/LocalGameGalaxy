/**
 * Winner, secret word and all roles of the finished round [ID: GAME-WHISPERWORD-RESULT]
 */
import React from 'react';
import { Button, List, ListItem, ListItemText, Paper, Stack, Typography } from '@mui/material';
import ReplayIcon from '@mui/icons-material/ReplayRounded';
import { useTranslation } from 'react-i18next';
import { GameOverBanner } from '../../../components/games/GameOverBanner';
import type { Team, WhisperwordPlayer } from '../logic/types';

interface ResultViewProps {
  players: WhisperwordPlayer[];
  word: string;
  winner: Team;
  accusedId: string;
  onPlayAgain: () => void;
}

export const ResultView: React.FC<ResultViewProps> = ({
  players,
  word,
  winner,
  accusedId,
  onPlayAgain,
}) => {
  const { t } = useTranslation();
  const accused = players.find((p) => p.id === accusedId);

  return (
    <Stack spacing={3} sx={{ maxWidth: 'sm', mx: 'auto', textAlign: 'center' }}>
      <Paper
        sx={{
          p: 4,
          borderRadius: 3,
          bgcolor: winner === 'readers' ? 'piece.green' : 'piece.red',
          color: 'piece.contrastText',
        }}
      >
        <GameOverBanner
          title={t(`games.whisperword.result.${winner}_win`)}
          titleProps={{ variant: 'h4', gutterBottom: true, sx: { fontWeight: 'bold' } }}
        >
          <Typography variant="h6">{t('games.whisperword.result.word_was', { word })}</Typography>
          {accused && (
            <Typography>
              {t('games.whisperword.result.accused', {
                name: accused.name,
                role: t(`games.whisperword.roles.${accused.role}`),
              })}
            </Typography>
          )}
        </GameOverBanner>
      </Paper>
      <Paper variant="outlined" sx={{ borderRadius: 3 }}>
        <List dense>
          {players.map((p) => (
            <ListItem key={p.id}>
              <ListItemText primary={p.name} secondary={t(`games.whisperword.roles.${p.role}`)} />
            </ListItem>
          ))}
        </List>
      </Paper>
      <Button variant="contained" size="large" startIcon={<ReplayIcon />} onClick={onPlayAgain}>
        {t('games.whisperword.result.play_again')}
      </Button>
    </Stack>
  );
};
