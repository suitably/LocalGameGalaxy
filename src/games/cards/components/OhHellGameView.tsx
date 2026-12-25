import React, { useState } from 'react';
import { Box, Button, Chip, Paper, Stack, TextField, Typography } from '@mui/material';
import PostAddRoundedIcon from '@mui/icons-material/PostAddRounded';
import { useTranslation } from 'react-i18next';
import { useOhHellState } from '../hooks/useOhHellState';
import { formatSignedPoints, sumCountInputs } from '../logic/cardPlayers';
import type { SavedCardGame } from '../logic/savedCardGame';
import type { CardGameDefinition } from '../logic/types';
import { CardGameHeader } from './common/CardGameHeader';
import { CardGameScoreSummary } from './common/CardGameScoreSummary';
import { CardPlayerScoreRow } from './common/CardPlayerScoreRow';
import { CardRoundTable, CardScoreHistoryDialog } from './common/CardScoreHistoryDialog';

interface OhHellGameViewProps {
  session: SavedCardGame;
  scoringRules?: CardGameDefinition['scoringRules'];
  onNewGame: () => void;
}

export const OhHellGameView: React.FC<OhHellGameViewProps> = ({
  session,
  scoringRules,
  onNewGame,
}) => {
  const { t } = useTranslation();

  const {
    players,
    phase,
    bids: currentBids,
    tricks: currentTricks,
    setProgress,
    restart,
    roundsSequence,
    roundsDone,
    roundIdx,
    finished,
    cardsThisRound,
    problem,
    handleCompleteRound,
    handleUndo,
  } = useOhHellState(session, scoringRules);
  const [historyOpen, setHistoryOpen] = useState(false);
  const totalBidsEntered = sumCountInputs(currentBids);
  const cardsLabel = t('games.cards.cards_count');

  const countInput = (
    label: string,
    value: string | undefined,
    onChange: (val: string) => void,
  ) => (
    <TextField
      size="small"
      type="number"
      label={label}
      value={value || ''}
      onChange={(e) => onChange(e.target.value)}
      sx={{ width: 120 }}
      inputProps={{ min: '0', max: String(cardsThisRound) }}
    />
  );

  return (
    <Box sx={{ width: '100%', maxWidth: 750, mx: 'auto', py: { xs: 1, sm: 2 } }}>
      <CardGameHeader
        roundLabel={`${t('games.cards.round')} ${roundIdx + 1}/${roundsSequence.length} (${cardsThisRound} ${cardsLabel})`}
        onNewGame={onNewGame}
        onRestart={restart}
        onHistory={() => setHistoryOpen(true)}
        onUndo={handleUndo}
      />

      <CardGameScoreSummary players={players} />

      {/* Phase indicator and total-bids hint */}
      <Paper
        elevation={0}
        sx={{
          p: 2,
          mb: 2,
          borderRadius: 3,
          bgcolor: 'background.paper',
          border: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1,
          }}
        >
          <Typography variant="subtitle1" sx={{ fontWeight: 800, color: 'secondary.light' }}>
            {finished
              ? t('games.cards.game_finished')
              : phase === 'bidding'
                ? `1. ${t('games.cards.phase_bidding')}`
                : `2. ${t('games.cards.phase_tricks')}`}
          </Typography>

          {!finished && (
            <Chip
              label={`${t('games.cards.total_bids')}: ${totalBidsEntered} / ${cardsThisRound} ${cardsLabel}`}
              size="small"
              color={totalBidsEntered === cardsThisRound ? 'warning' : 'info'}
              variant="outlined"
              sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
            />
          )}
        </Box>
      </Paper>

      <Stack spacing={1.5} sx={{ mb: 3 }}>
        {players.map((p) => (
          <CardPlayerScoreRow key={p.id}>
            <Box>
              <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                {p.name}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {t('games.cards.current_score')}: <strong>{p.score}P</strong>
              </Typography>
            </Box>

            {finished ? null : phase === 'bidding' ? (
              countInput(t('games.cards.bid_label'), currentBids[p.id], (val) =>
                setProgress((prev) => ({ ...prev, bids: { ...prev.bids, [p.id]: val } })),
              )
            ) : (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Chip
                  label={`${t('games.cards.bid_label')}: ${currentBids[p.id] || 0}`}
                  size="small"
                  variant="outlined"
                  sx={{ fontWeight: 600 }}
                />
                {countInput(t('games.cards.tricks_label'), currentTricks[p.id], (val) =>
                  setProgress((prev) => ({ ...prev, tricks: { ...prev.tricks, [p.id]: val } })),
                )}
              </Box>
            )}
          </CardPlayerScoreRow>
        ))}
      </Stack>

      {problem && (
        <Typography variant="body2" color="text.secondary" align="center" sx={{ mb: 1 }}>
          {t(`games.cards.ohell_problem.${problem}`, { max: cardsThisRound })}
        </Typography>
      )}

      {finished ? (
        <Button
          variant="contained"
          size="large"
          fullWidth
          startIcon={<PostAddRoundedIcon />}
          onClick={onNewGame}
          sx={{ py: 1.5 }}
        >
          {t('games.cards.new_game')}
        </Button>
      ) : phase === 'bidding' ? (
        <Button
          variant="contained"
          color="primary"
          size="large"
          fullWidth
          disabled={problem !== null}
          onClick={() => setProgress((prev) => ({ ...prev, phase: 'tricks' }))}
          sx={{ py: 1.5 }}
        >
          {t('games.cards.continue_to_tricks')}
        </Button>
      ) : (
        <Button
          variant="contained"
          color="primary"
          size="large"
          fullWidth
          disabled={problem !== null}
          onClick={handleCompleteRound}
          sx={{ py: 1.5 }}
        >
          {t('games.cards.complete_round')}
        </Button>
      )}

      <CardScoreHistoryDialog
        open={historyOpen}
        title={t('games.cards.score_table')}
        maxWidth="md"
        onClose={() => setHistoryOpen(false)}
      >
        <CardRoundTable
          players={players}
          roundCount={Math.max(roundsDone, roundIdx + 1)}
          leadingHeaders={[cardsLabel]}
          leadingCells={(rNum) => [roundsSequence[rNum]]}
          renderScore={(p, rNum) => {
            const bid = p.bids[rNum];
            const trick = p.tricksWon[rNum];
            if (bid === undefined || trick === undefined) return '-';
            return `${bid}/${trick} (${formatSignedPoints(p.roundScores[rNum])}P)`;
          }}
        />
      </CardScoreHistoryDialog>
    </Box>
  );
};
