import { defaultPlayerName } from '../../../lib/defaultPlayerName';
import React, { useState } from 'react';
import { Box, Card, CardActionArea, Chip, Stack, Typography } from '@mui/material';
import BrushRoundedIcon from '@mui/icons-material/BrushRounded';
import PsychologyRoundedIcon from '@mui/icons-material/PsychologyRounded';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { formatDate } from '../../../lib/utils/formatDate';
import { playerAssignment } from '../logic/playerAssignment';
import { gameNameOverride } from '../logic/gameNameOverride';
import type { GuessArtGameRecord } from '../logic/types';
import { ActiveGameActions } from './ActiveGameActions';

interface ActiveGamesListProps {
  games: GuessArtGameRecord[];
  onResumeGame: (gameId: string) => void;
  onDeleteGame: (gameId: string) => void;
  onOpenHistory?: (gameId: string) => void;
  onEditGame?: (game: GuessArtGameRecord) => void;
  onOpenShareLinks?: (game: GuessArtGameRecord) => void;
}

export const ActiveGamesList: React.FC<ActiveGamesListProps> = ({
  games,
  onResumeGame,
  onDeleteGame,
  onOpenHistory,
  onEditGame,
  onOpenShareLinks,
}) => {
  const { t, i18n } = useTranslation();
  const [pendingDelete, setPendingDelete] = useState<GuessArtGameRecord | null>(null);

  if (!games || games.length === 0) {
    return null;
  }

  return (
    <Stack spacing={1.5}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="subtitle2" color="text.secondary" fontWeight={700}>
          {t('guessart.activeGamesTitle')} ({games.length})
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {t('guessart.asyncMultiplayerHint')}
        </Typography>
      </Box>

      {games.map((game) => {
        const playerNames = game.players.map((p) => p.name).join(', ');
        const dateStr = formatDate(game.updatedAt, i18n.language);
        const isDrawing = game.status === 'drawing' || game.status === 'selecting';

        const drawerIdx =
          game.status === 'guessing'
            ? (game.currentPlayerIndex - 1 + game.players.length) % (game.players.length || 1)
            : game.currentPlayerIndex % (game.players.length || 1);
        const drawerName = game.players[drawerIdx]?.name || defaultPlayerName(1);
        const guesserName =
          game.players[(drawerIdx + 1) % (game.players.length || 1)]?.name || defaultPlayerName(2);
        const isGameHost = game.players[0]
          ? playerAssignment.isLocal(game, game.players[0].id)
          : false;

        return (
          <Card
            key={game.id}
            sx={{
              borderRadius: 3,
              border: '1px solid',
              borderColor: 'divider',
              boxShadow: 0,
            }}
          >
            {/* Phones: the buttons get their own row, next to them the names have no room. */}
            <Box
              sx={{
                display: 'flex',
                flexDirection: { xs: 'column', sm: 'row' },
                alignItems: { xs: 'stretch', sm: 'center' },
                p: 1.5,
              }}
            >
              <CardActionArea
                onClick={() => onResumeGame(game.id)}
                sx={{ flex: { sm: 1 }, minWidth: 0, p: 0.5, borderRadius: 2 }}
              >
                <Box
                  display="flex"
                  justifyContent="space-between"
                  alignItems="center"
                  flexWrap="wrap"
                  gap={0.5}
                >
                  <Box
                    sx={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      columnGap: 1,
                      rowGap: 0.5,
                      minWidth: 0,
                    }}
                  >
                    <Typography
                      variant="subtitle1"
                      fontWeight={700}
                      sx={{ minWidth: 0, overflowWrap: 'anywhere' }}
                    >
                      {drawerName} vs. {guesserName}
                    </Typography>
                    <Chip
                      label={t('guessart.roundHeader', { round: game.roundNumber })}
                      size="small"
                      variant="outlined"
                      sx={{ fontSize: '0.75rem', height: 20 }}
                    />
                    {gameNameOverride.getEffectiveGameName(game.id, game.name) && (
                      <Chip
                        label={gameNameOverride.getEffectiveGameName(game.id, game.name)}
                        size="small"
                        variant="filled"
                        sx={{ fontSize: '0.75rem', height: 20, bgcolor: 'action.selected' }}
                      />
                    )}
                  </Box>
                  <Chip
                    icon={
                      isDrawing ? (
                        <BrushRoundedIcon sx={{ fontSize: '0.9rem !important' }} />
                      ) : (
                        <PsychologyRoundedIcon sx={{ fontSize: '0.9rem !important' }} />
                      )
                    }
                    label={isDrawing ? t('guessart.statusDrawing') : t('guessart.statusGuessing')}
                    size="small"
                    color={isDrawing ? 'primary' : 'secondary'}
                    sx={{ fontWeight: 700, fontSize: '0.75rem' }}
                  />
                </Box>
                <Typography variant="body2" color="text.secondary" noWrap sx={{ mt: 0.5 }}>
                  {playerNames}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {dateStr}
                </Typography>
              </CardActionArea>

              <ActiveGameActions
                onShare={isGameHost && onOpenShareLinks ? () => onOpenShareLinks(game) : undefined}
                onEdit={onEditGame && (() => onEditGame(game))}
                onHistory={onOpenHistory && (() => onOpenHistory(game.id))}
                onResume={() => onResumeGame(game.id)}
                onDelete={() => setPendingDelete(game)}
              />
            </Box>
          </Card>
        );
      })}

      {pendingDelete && (
        <ConfirmDialog
          open
          title={t('guessart.deleteGameTitle')}
          message={t('guessart.deleteGameMessage', {
            name:
              gameNameOverride.getEffectiveGameName(pendingDelete.id, pendingDelete.name) ||
              pendingDelete.players.map((p) => p.name).join(', '),
            count: pendingDelete.roundNumber,
          })}
          confirmText={t('common.delete')}
          confirmColor="error"
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => {
            onDeleteGame(pendingDelete.id);
            setPendingDelete(null);
          }}
        />
      )}
    </Stack>
  );
};
