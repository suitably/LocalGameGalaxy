import React, { useState } from 'react';
import { Box, Button, Paper, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useSchwimmenState } from '../hooks/useSchwimmenState';
import type { SavedCardGame } from '../logic/savedCardGame';
import { CardGameHeader } from './common/CardGameHeader';
import { SchwimmenBlitzDialog, SchwimmenHistoryDialog } from './SchwimmenDialogs';
import { SchwimmenPlayerCard } from './SchwimmenPlayerCard';
import { SchwimmenResult } from './SchwimmenResult';

interface SchwimmenGameViewProps {
  session: SavedCardGame;
  defaultLives?: number;
  onNewGame: () => void;
}

export const SchwimmenGameView: React.FC<SchwimmenGameViewProps> = ({
  session,
  defaultLives = 3,
  onNewGame,
}) => {
  const { t } = useTranslation();
  const game = useSchwimmenState(session, defaultLives);
  const [historyOpen, setHistoryOpen] = useState(false);

  const { outcome, roundHistory, selectedLoserIds } = game;
  const roundOpen = !outcome && game.activePlayers.length > 1;

  return (
    <Box sx={{ width: '100%', maxWidth: 700, mx: 'auto', py: { xs: 1, sm: 2 } }}>
      <CardGameHeader
        roundLabel={`${t('games.cards.round')} ${game.roundNumber}`}
        onNewGame={onNewGame}
        onRestart={game.restart}
        onUndo={roundHistory.length > 0 ? game.undo : undefined}
        onHistory={roundHistory.length > 0 ? () => setHistoryOpen(true) : undefined}
      />

      {roundOpen && (
        <Paper
          elevation={0}
          sx={{
            p: 1.5,
            mb: 2,
            borderRadius: 3,
            bgcolor: 'background.paper',
            border: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
            {t('games.cards.schwimmen.hint')}
          </Typography>
        </Paper>
      )}

      <Stack spacing={1.5} sx={{ mb: 3 }}>
        {game.players.map((player) => (
          <SchwimmenPlayerCard
            key={player.id}
            player={player}
            isMarkedLoser={selectedLoserIds.includes(player.id)}
            actionsEnabled={!outcome}
            onToggleLoser={() => game.toggleLoser(player.id)}
            onBlitz={() => game.setBlitzConfirmPlayer(player)}
            onAdjustLife={(delta) => game.adjustLife(player.id, delta)}
          />
        ))}
      </Stack>

      {roundOpen && (
        <Button
          variant="contained"
          color="primary"
          size="large"
          fullWidth
          disabled={selectedLoserIds.length === 0}
          onClick={game.evaluateRound}
          sx={{ py: 1.5, fontSize: '1.05rem' }}
        >
          {selectedLoserIds.length === 0
            ? t('games.cards.schwimmen.select_loser_btn')
            : `${t('games.cards.schwimmen.deduct_lives_btn')} (${selectedLoserIds.length} ${t('games.cards.schwimmen.lives_deducted')})`}
        </Button>
      )}

      {outcome && <SchwimmenResult outcome={outcome} onRestart={game.restart} />}

      <SchwimmenBlitzDialog
        player={game.blitzConfirmPlayer}
        onCancel={() => game.setBlitzConfirmPlayer(null)}
        onConfirm={game.executeBlitz}
      />
      <SchwimmenHistoryDialog
        open={historyOpen}
        entries={roundHistory}
        onClose={() => setHistoryOpen(false)}
      />
    </Box>
  );
};
