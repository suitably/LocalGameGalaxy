/**
 * Word Guess in a party room: the same word on every phone, as a race [ID: GAME-WORDLE-ROOM-VIEW]
 *
 * The host starts each round; a device without a seat is the table and shows the colour rows.
 */
import React, { useCallback } from 'react';
import { Box, Button, Typography } from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrowRounded';
import { useTranslation } from 'react-i18next';
import { useScreenFocus } from '../../components/Layout/useScreenFocus';
import { usePageTitle } from '../../context/titleContextCore';
import { GameLayout } from '../../components/Layout/GameLayout';
import { PartyRoomConnecting, PartyRoomNotices, PartyRoomScoreboard } from '../../modules/party';
import { RaceBoard } from './components/room/RaceBoard';
import { RaceStandings } from './components/room/RaceStandings';
import { useWordleRoom } from './hooks/useWordleRoom';
import { rankRace } from './logic/wordleRace';

export const WordleRoomGame: React.FC<{ roomId: string }> = ({ roomId }) => {
  const { t } = useTranslation();
  usePageTitle(t('games.wordle.title'));
  const { room, view, dispatch, synced, retry, start } = useWordleRoom(roomId);
  useScreenFocus(view?.phase);
  const onGuess = useCallback(
    (guess: string) => dispatch({ type: 'GUESS', playerId: room.myId, guess }),
    [dispatch, room.myId],
  );

  if (!synced || !view)
    return (
      <PartyRoomConnecting label={t('wordle.room.connecting')} roomId={roomId} onRetry={retry} />
    );

  const best = rankRace(view.players)[0];
  const startButton = (label: string) => (
    <Box sx={{ textAlign: 'center', my: 2 }}>
      <Button
        variant="contained"
        startIcon={<PlayArrowIcon />}
        onClick={start}
        disabled={room.players.length === 0}
        sx={{ minHeight: 48 }}
      >
        {label}
      </Button>
    </Box>
  );

  return (
    <GameLayout dense maxWidth="sm">
      <Box sx={{ py: 2 }}>
        <PartyRoomNotices roomId={roomId} hostId={view.hostId} />
        <PartyRoomScoreboard
          myId={room.myId}
          entries={view.players.map((p) => ({
            id: p.id,
            name: p.name,
            score: p.wins,
            pending: view.phase === 'playing' && !p.done,
          }))}
        />

        {view.phase === 'lobby' && (
          <>
            <Typography textAlign="center">{t('wordle.room.rules')}</Typography>
            {room.isHost ? (
              startButton(t('wordle.room.start'))
            ) : (
              <Typography color="text.secondary" textAlign="center" mt={2}>
                {t('wordle.room.waiting_start')}
              </Typography>
            )}
          </>
        )}

        {view.phase === 'playing' && (
          <>
            {view.me ? (
              <RaceBoard view={view} me={view.me} onGuess={onGuess} />
            ) : (
              <>
                <Typography color="text.secondary" textAlign="center" mb={2}>
                  {t(room.isHost ? 'wordle.room.host_hint' : 'wordle.room.table_hint')}
                </Typography>
                <RaceStandings view={view} />
              </>
            )}
            {room.isHost && (
              <Box sx={{ textAlign: 'center', mt: 2 }}>
                <Button onClick={() => dispatch({ type: 'FINISH' })} sx={{ minHeight: 48 }}>
                  {t('wordle.room.end_round')}
                </Button>
              </Box>
            )}
          </>
        )}

        {view.phase === 'results' && (
          <>
            <Typography variant="h5" fontWeight={800} textAlign="center">
              {best && best.solvedMs !== null
                ? t('wordle.room.winner', { name: best.name })
                : t('wordle.room.no_winner')}
            </Typography>
            <Typography textAlign="center" mb={2}>
              {t('wordle.modal.target_was')} <strong>{view.target}</strong>
            </Typography>
            <RaceStandings view={view} />
            {room.isHost && startButton(t('wordle.room.next_round'))}
          </>
        )}
      </Box>
    </GameLayout>
  );
};
