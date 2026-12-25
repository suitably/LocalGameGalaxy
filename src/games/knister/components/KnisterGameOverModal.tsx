import React from 'react';
import { rankByScoreDesc } from '../../../lib/utils/ranking';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Typography,
  Divider,
} from '@mui/material';
import ReplayIcon from '@mui/icons-material/ReplayRounded';
import { useTranslation } from 'react-i18next';
import { GameOverBanner } from '../../../components/games/GameOverBanner';
import { RankedPlayerList } from '../../../components/games/RankedPlayerList';
import { calculateBoardScores } from '../logic/knisterScoring';
import type { KnisterPlayer } from '../logic/types';

interface KnisterGameOverModalProps {
  open: boolean;
  players: KnisterPlayer[];
  /** This device's record (`useKnisterHighScore`). */
  highScore: number;
  /** The total that counts for this device's record; `null` for a device without a sheet. */
  ownScore: number | null;
  onNewGame: () => void;
  onClose: () => void;
}

export const KnisterGameOverModal: React.FC<KnisterGameOverModalProps> = ({
  open,
  players,
  highScore,
  ownScore,
  onNewGame,
  onClose,
}) => {
  const { t } = useTranslation();

  const rankedPlayers = rankByScoreDesc(
    players.map((p) => ({
      player: p,
      scores: calculateBoardScores(p.grid),
    })),
    (r) => r.scores.totalScore,
  );

  const isNewHighScore = ownScore !== null && ownScore >= highScore && ownScore > 0;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="xs"
      fullWidth
      PaperProps={{
        sx: {
          bgcolor: 'background.paper',
          borderRadius: 5,
          border: 1,
          borderColor: 'divider',
          boxShadow: '0 24px 64px rgba(0,0,0,0.6)',
          textAlign: 'center',
          p: 2,
        },
      }}
    >
      <DialogTitle>
        <GameOverBanner
          trophy={{ size: 56, color: 'warning.main' }}
          title={t('games.knister.game_over_title')}
          titleProps={{ component: 'span', sx: { display: 'block', fontWeight: 800 } }}
        >
          {isNewHighScore && (
            <Typography
              variant="subtitle2"
              component="span"
              sx={{ display: 'block', color: 'success.main', fontWeight: 700, mt: 0.5 }}
            >
              {t('games.knister.new_high_score')}
            </Typography>
          )}
        </GameOverBanner>
      </DialogTitle>

      <DialogContent>
        <RankedPlayerList
          players={rankedPlayers.map(({ item: { player, scores }, rank }) => ({
            rank,
            id: player.id,
            name: player.name,
            score: `${scores.totalScore}P`,
            detail: (
              <Typography variant="caption" color="text.secondary">
                {t('games.knister.score_breakdown', {
                  rows: scores.rows.reduce((a, b) => a + b.points, 0),
                  cols: scores.cols.reduce((a, b) => a + b.points, 0),
                  diagonals: scores.mainDiag.points * 2 + scores.antiDiag.points * 2,
                })}
              </Typography>
            ),
          }))}
        />

        <Divider sx={{ my: 2 }} />

        <Typography variant="body2" color="text.secondary">
          {t('games.knister.high_score_label')}:{' '}
          <strong>{t('games.knister.high_score_value', { count: highScore })}</strong>
        </Typography>
      </DialogContent>

      <DialogActions sx={{ flexDirection: 'column', gap: 1, p: 2 }}>
        <Button
          variant="contained"
          color="warning"
          size="large"
          fullWidth
          startIcon={<ReplayIcon />}
          onClick={onNewGame}
          sx={{ borderRadius: 999, fontWeight: 700 }}
        >
          {t('games.knister.play_again')}
        </Button>
        <Button onClick={onClose} variant="text" fullWidth sx={{ color: 'text.secondary' }}>
          {t('common.close')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
