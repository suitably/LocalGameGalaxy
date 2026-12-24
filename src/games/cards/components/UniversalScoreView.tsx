import React, { useState } from 'react';
import { Box, Button, Stack } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import { useTranslation } from 'react-i18next';
import { useTrackerProgress } from '../hooks/useTrackerProgress';
import {
  addRoundScores,
  completedRounds,
  createCardPlayers,
  formatSignedPoints,
  removeLastRound,
} from '../logic/cardPlayers';
import {
  isUniversalProgress,
  type SavedCardGame,
  type UniversalProgress,
} from '../logic/savedCardGame';
import { ModernScoreAdjuster } from './ModernScoreAdjuster';
import { CardGameHeader } from './common/CardGameHeader';
import { CardGameScoreSummary } from './common/CardGameScoreSummary';
import { CardRoundTable, CardScoreHistoryDialog } from './common/CardScoreHistoryDialog';

interface UniversalScoreViewProps {
  session: SavedCardGame;
  onNewGame: () => void;
}

export const UniversalScoreView: React.FC<UniversalScoreViewProps> = ({ session, onNewGame }) => {
  const { t } = useTranslation();
  const theme = useTheme();

  const { progress, setProgress, restart } = useTrackerProgress<UniversalProgress>(
    session,
    isUniversalProgress,
    () => ({ players: createCardPlayers(session.players), deltas: {} }),
  );
  const { players, deltas: currentDeltas } = progress;
  const roundNumber = completedRounds(players) + 1;
  const [historyOpen, setHistoryOpen] = useState(false);

  const handleDeltaChange = (playerId: string, val: number) =>
    setProgress((prev) => ({ ...prev, deltas: { ...prev.deltas, [playerId]: val } }));

  const handleApplyRoundScores = () =>
    setProgress({ players: addRoundScores(players, currentDeltas), deltas: {} });

  const handleUndo = () => setProgress({ players: removeLastRound(players), deltas: {} });

  const totalDeltasNonZero = Object.values(currentDeltas).some((d) => d !== 0);
  const roundLabel = `${t('games.cards.round')} ${roundNumber}`;

  return (
    <Box sx={{ width: '100%', maxWidth: 720, mx: 'auto', py: { xs: 1, sm: 2 } }}>
      <CardGameHeader
        roundLabel={roundLabel}
        onNewGame={onNewGame}
        onRestart={restart}
        onUndo={roundNumber > 1 ? handleUndo : undefined}
        onHistory={roundNumber > 1 ? () => setHistoryOpen(true) : undefined}
      />

      <CardGameScoreSummary players={players} />

      <Stack spacing={2} sx={{ mb: 3 }}>
        {players.map((p) => (
          <ModernScoreAdjuster
            key={p.id}
            playerName={p.name}
            currentTotal={p.score}
            delta={currentDeltas[p.id] || 0}
            onChange={(val) => handleDeltaChange(p.id, val)}
            accentColor={theme.palette.piece.orange}
          />
        ))}
      </Stack>

      <Button
        variant="contained"
        color="primary"
        size="large"
        fullWidth
        startIcon={<CheckCircleRoundedIcon />}
        onClick={handleApplyRoundScores}
        disabled={!totalDeltasNonZero && roundNumber > 1}
        sx={{ py: 1.5, fontSize: '1.05rem' }}
      >
        {t('games.cards.complete_round')} ({roundLabel})
      </Button>

      <CardScoreHistoryDialog
        open={historyOpen}
        title={t('games.cards.round_history')}
        onClose={() => setHistoryOpen(false)}
      >
        <CardRoundTable
          players={players}
          roundCount={roundNumber - 1}
          renderScore={(p, rIdx) => {
            const scoreVal = p.roundScores[rIdx];
            return scoreVal !== undefined ? `${formatSignedPoints(scoreVal)}P` : '-';
          }}
        />
      </CardScoreHistoryDialog>
    </Box>
  );
};
