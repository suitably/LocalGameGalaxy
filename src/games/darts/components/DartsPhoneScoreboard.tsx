import { Box, Button, Paper, Typography } from '@mui/material';
import EmojiEventsIcon from '@mui/icons-material/EmojiEventsRounded';
import ReplayIcon from '@mui/icons-material/ReplayRounded';
import { useTranslation } from 'react-i18next';
import { scoreText } from '../../../lib/themeTokens';
import type { useDartsGame } from '../useDartsGame';
import { COUNT_UP_ROUNDS } from '../logic/dartsReducer';
import type { Player } from '../logic/dartsTypes';
import { throwLabel } from '../logic/dartThrow';
import { lastTurnOf, splitPlayers } from '../logic/scoreboard';

type DartsGameState = ReturnType<typeof useDartsGame>;

/** Name and score of a player in the row, with the last turn below. */
function PlayerChip({ player, state }: { player: Player; state: DartsGameState }) {
  const { t } = useTranslation();
  const lastTurn = lastTurnOf(state.turns, player.id);
  let lastTurnText = '–';
  if (lastTurn) {
    lastTurnText = lastTurn.busted
      ? t('games.darts.busted')
      : t('games.darts.last_turn_points', { points: lastTurn.points });
  }
  return (
    <Paper
      component="li"
      elevation={0}
      sx={{
        flex: '1 0 auto',
        borderRadius: 3,
        border: 1,
        borderColor: 'divider',
        px: 1.5,
        py: 0.25,
      }}
    >
      <Box
        sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 1 }}
      >
        <Typography noWrap sx={{ maxWidth: 112 }}>
          {player.name}
        </Typography>
        <Typography sx={{ ...scoreText, fontWeight: 700 }}>
          {state.getPlayerScore(player.id)}
        </Typography>
      </Box>
      <Typography variant="caption" component="div" color="text.secondary" noWrap>
        {lastTurnText}
      </Typography>
    </Paper>
  );
}

/**
 * Upright phone: everything stays above the number pad at 360 x 640, also in extra large text
 * (#2277, `scripts/e2e/dartsScores.mjs`). One low card and one row that scrolls sideways.
 */
export function DartsPhoneScoreboard({ state }: { state: DartsGameState }) {
  const { t } = useTranslation();
  const { players, currentPlayerIndex, currentTurnThrows, result } = state;
  const isOver = result.status !== 'running';
  const { focus, others } = splitPlayers(players, currentPlayerIndex, result);
  // The names of a draw may not fit on the card, so the row then has everyone.
  const isDraw = result.status === 'draw';
  const row = isDraw ? players : others;
  const names = { bull: t('games.darts.bull'), bullseye: t('games.darts.bullseye') };

  return (
    <Box sx={{ px: 1, py: 0.5, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
      <Paper
        elevation={0}
        sx={{
          borderRadius: 4,
          px: 1.5,
          py: 0.5,
          bgcolor: isOver ? 'success.light' : 'primary.light',
          color: 'primary.contrastText',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {result.status === 'won' && (
            <EmojiEventsIcon aria-hidden sx={{ color: 'warning.main', fontSize: 32 }} />
          )}
          <Typography variant="h5" component="div" noWrap sx={{ flex: 1 }}>
            {focus.map((p) => p.name).join(', ')}
          </Typography>
          {/* Read from the oche: grows with the height the window has to spare. */}
          <Typography
            component="div"
            sx={{
              ...scoreText,
              fontWeight: 800,
              fontSize: 'clamp(2.5rem, 8dvh, 4.5rem)',
              lineHeight: 1,
            }}
          >
            {state.getPlayerScore(focus[0].id)}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minHeight: 32 }}>
          {state.settings.mode === 'count_up' && !isOver && (
            <Typography variant="body2" noWrap sx={{ flexShrink: 0 }}>
              {t('games.darts.round', { current: state.round, total: COUNT_UP_ROUNDS })}
            </Typography>
          )}
          {isDraw && <Typography noWrap>{t('games.darts.draw')}</Typography>}
          <Box sx={{ flex: 1 }} />
          {!isOver &&
            currentTurnThrows.map((throwData, i) => (
              <Typography key={i} noWrap sx={{ fontWeight: 'bold' }}>
                {throwLabel(throwData, names)}
              </Typography>
            ))}
          {isOver && (
            <Button
              variant="contained"
              color="inherit"
              startIcon={<ReplayIcon />}
              onClick={state.resetGame}
              sx={{ bgcolor: 'background.paper', color: 'text.primary', flexShrink: 0 }}
            >
              {t('games.darts.new_game')}
            </Button>
          )}
        </Box>
      </Paper>

      {row.length > 0 && (
        <Box
          component="ul"
          aria-label={t(isDraw ? 'common.players' : 'games.darts.other_players')}
          sx={{ display: 'flex', gap: 1, m: 0, p: 0, listStyle: 'none', overflowX: 'auto' }}
        >
          {row.map((player) => (
            <PlayerChip key={player.id} player={player} state={state} />
          ))}
        </Box>
      )}
    </Box>
  );
}
