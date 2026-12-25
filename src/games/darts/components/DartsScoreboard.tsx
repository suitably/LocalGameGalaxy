import {
  Box,
  Button,
  Typography,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useDartsGame } from '../useDartsGame';
import { scoreText } from '../../../lib/themeTokens';
import { COUNT_UP_ROUNDS } from '../logic/dartsReducer';
import { throwLabel } from '../logic/dartThrow';
import EmojiEventsIcon from '@mui/icons-material/EmojiEventsRounded';
import ReplayIcon from '@mui/icons-material/ReplayRounded';

type DartsGameState = ReturnType<typeof useDartsGame>;

interface Props {
  state: DartsGameState;
  /** Short landscape: smaller score and padding, header not sticky. */
  compact?: boolean;
}

export function DartsScoreboard({ state, compact = false }: Props) {
  const { t } = useTranslation();
  const { players, currentPlayerIndex, getPlayerScore, currentTurnThrows, turns, result } = state;
  const isOver = result.status !== 'running';
  const winner = result.status === 'won' ? result.winnerId : null;
  const tied =
    result.status === 'draw' ? players.filter((p) => result.playerIds.includes(p.id)) : [];

  const currentPlayer = players[currentPlayerIndex] || players[0];
  const focusPlayer = winner
    ? players.find((p) => p.id === winner) || currentPlayer
    : currentPlayer;
  const focusIds = tied.length > 0 ? tied.map((p) => p.id) : [focusPlayer.id];
  const otherPlayers = players.filter((p) => !focusIds.includes(p.id));

  const renderPlayerHistory = (playerId: string, isWinner: boolean) => {
    const playerTurns = turns.filter((turn) => turn.playerId === playerId);
    const lastTurn = playerTurns.length > 0 ? playerTurns[playerTurns.length - 1] : null;

    if (isOver && !isWinner) return null;

    if (focusPlayer.id === playerId && !isOver) {
      return currentTurnThrows.map((throwData, i) => (
        <Typography key={i} variant="h6" sx={{ fontWeight: 'bold' }}>
          {throwLabel(throwData, {
            bull: t('games.darts.bull'),
            bullseye: t('games.darts.bullseye'),
          })}
        </Typography>
      ));
    }

    if (lastTurn && !isWinner) {
      return (
        <Typography
          variant="body1"
          color="inherit"
          sx={{ opacity: 0.8, width: '100%', textAlign: 'center' }}
        >
          {lastTurn.busted
            ? t('games.darts.busted')
            : t('games.darts.last_score', {
                score: Math.abs(lastTurn.scoreBefore - lastTurn.scoreAfter),
              })}
        </Typography>
      );
    }

    return null;
  };

  return (
    <Box
      sx={{
        p: compact ? 1 : 2,
        display: 'flex',
        flexDirection: { xs: 'column', md: 'row' },
        gap: compact ? 1 : 2,
        height: '100%',
      }}
    >
      {/* Left Side: Active/Winner Player */}
      <Paper
        elevation={0}
        sx={{
          borderRadius: 5,
          flex: { xs: 'none', md: 1 },
          p: compact ? 1 : { xs: 1.5, md: 3 },
          bgcolor: isOver ? 'success.light' : 'primary.light',
          color: 'primary.contrastText',
          position: compact ? 'relative' : { xs: 'sticky', md: 'relative' },
          top: compact ? 'auto' : { xs: 0, md: 'auto' },
          zIndex: { xs: 10, md: 1 },
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: { xs: 'auto', md: 'auto' },
        }}
      >
        {state.settings.mode === 'count_up' && (
          <Typography variant="body2">
            {t('games.darts.round', { current: state.round, total: COUNT_UP_ROUNDS })}
          </Typography>
        )}
        {result.status === 'draw' && <Typography variant="h4">{t('games.darts.draw')}</Typography>}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, maxWidth: '100%' }}>
          {winner && (
            <EmojiEventsIcon
              aria-hidden
              sx={{ color: 'warning.main', fontSize: 32, flexShrink: 0 }}
            />
          )}
          <Typography variant="h5" noWrap>
            {tied.length > 0 ? tied.map((p) => p.name).join(', ') : focusPlayer.name}
          </Typography>
        </Box>

        <Typography
          variant="h1"
          component="div"
          sx={{
            ...scoreText,
            my: compact ? 0 : { xs: 0.5, md: 2 },
            fontWeight: 800,
            fontSize: compact ? '3.5rem' : { xs: '3.5rem', sm: '5rem', md: '6rem' },
            lineHeight: 1,
          }}
        >
          {getPlayerScore(focusPlayer.id)}
        </Typography>

        <Box sx={{ display: 'flex', justifyContent: 'center', gap: 2, height: 32, width: '100%' }}>
          {renderPlayerHistory(focusPlayer.id, winner === focusPlayer.id)}
        </Box>

        {isOver && (
          <Button
            variant="contained"
            color="inherit"
            startIcon={<ReplayIcon />}
            onClick={state.resetGame}
            sx={{ mt: 1, bgcolor: 'background.paper', color: 'text.primary' }}
          >
            {t('games.darts.new_game')}
          </Button>
        )}
      </Paper>

      {/* Right Side: Other Players */}
      {otherPlayers.length > 0 && (
        <Paper
          elevation={0}
          sx={{
            borderRadius: 5,
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          <TableContainer sx={{ flex: 1, maxHeight: 'none' }}>
            <Table
              size="small"
              stickyHeader
              sx={
                compact
                  ? {
                      '& .MuiTableCell-root': { px: 0.5 },
                      '& .MuiTableCell-head': { fontSize: '0.75rem' },
                    }
                  : undefined
              }
            >
              <TableHead>
                <TableRow>
                  <TableCell>{t('games.darts.player')}</TableCell>
                  <TableCell align="right">{t('games.darts.score_label')}</TableCell>
                  <TableCell align="right">{t('games.darts.last_turn_label')}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {otherPlayers.map((player) => {
                  const score = getPlayerScore(player.id);
                  const playerTurns = turns.filter((turn) => turn.playerId === player.id);
                  const lastTurn =
                    playerTurns.length > 0 ? playerTurns[playerTurns.length - 1] : null;

                  let lastTurnText = '';
                  if (lastTurn) {
                    lastTurnText = lastTurn.busted
                      ? t('games.darts.busted')
                      : t('games.darts.last_score', {
                          score: Math.abs(lastTurn.scoreBefore - lastTurn.scoreAfter),
                        });
                  }

                  return (
                    <TableRow key={player.id}>
                      <TableCell component="th" scope="row">
                        <Typography noWrap sx={{ maxWidth: { xs: 80, sm: 120 } }}>
                          {player.name}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Typography sx={{ ...scoreText, fontWeight: 700 }}>{score}</Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="body2" color="text.secondary" noWrap>
                          {lastTurnText}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      )}
    </Box>
  );
}
