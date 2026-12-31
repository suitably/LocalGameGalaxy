/**
 * Imposter in a party room: every player's card on their own phone [ID: GAME-IMPOSTER-ROOM-VIEW]
 *
 * The host sets the round up and steers it; each device receives only its own sealed view
 * (`useImposterRoom`). A device without a seat is the table: phase, progress and the result.
 */
import React, { useCallback } from 'react';
import { Box, Button, Typography } from '@mui/material';
import ReplayIcon from '@mui/icons-material/ReplayRounded';
import { useTranslation } from 'react-i18next';
import { useScreenFocus } from '../../components/Layout/useScreenFocus';
import { usePageTitle } from '../../context/titleContextCore';
import { PartyRoomConnecting, PartyRoomNotices, SkipAwayPlayers } from '../../modules/party';
import { GameSetup } from './components/GameSetup';
import { ImposterDbGate } from './components/ImposterDbGate';
import { ImposterResult } from './components/ImposterResult';
import { RoomCard } from './components/room/RoomCard';
import { RoomCountdown } from './components/room/RoomCountdown';
import { RoomVote } from './components/room/RoomVote';
import { useImposterRoom } from './hooks/useImposterRoom';
import { GameLayout } from '../../components/Layout/GameLayout';
import { SetupLayout } from '../../components/Layout/SetupLayout';

export const ImposterRoomGame: React.FC<{ roomId: string }> = ({ roomId }) => {
  const { t } = useTranslation();
  usePageTitle(t('games.imposter.title'));
  const { view, dispatch, synced, retry, isHost, db, start, room } = useImposterRoom(roomId);
  useScreenFocus(view?.phase);
  const startVote = useCallback(() => dispatch({ type: 'START_VOTE' }), [dispatch]);

  if (!synced || !view)
    return (
      <PartyRoomConnecting
        label={t('games.imposter.room.connecting')}
        roomId={roomId}
        onRetry={retry}
      />
    );
  const me = view.me;
  const progress = (count: number) => ({ count, total: view.players.length });

  const body = () => {
    switch (view.phase) {
      case 'SETUP':
        if (!isHost)
          return (
            <Typography textAlign="center">{t('games.imposter.room.waiting_setup')}</Typography>
          );
        return (
          <ImposterDbGate db={db}>
            <GameSetup players={view.players} onStartGame={(setup) => void start(setup)} />
          </ImposterDbGate>
        );
      case 'REVEAL':
        return (
          <>
            {me && (
              <RoomCard me={me} onSeen={() => dispatch({ type: 'SEEN', playerId: room.myId })} />
            )}
            <Typography color="text.secondary" textAlign="center">
              {t('games.imposter.room.seen_waiting', progress(view.seenCount))}
            </Typography>
          </>
        );
      case 'DISCUSS':
        return (
          <>
            {me && <RoomCard me={me} />}
            {view.discussEndsAt !== null && (
              <RoomCountdown
                endsAt={view.discussEndsAt}
                onTimeUp={isHost ? startVote : undefined}
              />
            )}
            <Typography color="text.secondary" textAlign="center" sx={{ mb: 2 }}>
              {t('games.imposter.room.discuss_hint')}
            </Typography>
            {isHost && (
              <Box textAlign="center">
                <Button variant="contained" onClick={startVote} sx={{ minHeight: 48 }}>
                  {t('games.imposter.room.start_vote')}
                </Button>
              </Box>
            )}
          </>
        );
      case 'VOTING':
        return me ? (
          <RoomVote
            view={view}
            onVote={(target) => dispatch({ type: 'VOTE', playerId: room.myId, target })}
          />
        ) : (
          <Typography color="text.secondary" textAlign="center">
            {t('games.imposter.room.voted_waiting', progress(view.votedCount))}
          </Typography>
        );
      case 'RESULT':
        return view.result ? (
          <ImposterResult players={view.players} result={view.result}>
            {isHost && (
              <Button
                variant="contained"
                size="large"
                startIcon={<ReplayIcon />}
                onClick={() => dispatch({ type: 'NEW_ROUND' })}
              >
                {t('games.imposter.room.new_round')}
              </Button>
            )}
          </ImposterResult>
        ) : null;
      default:
        return null;
    }
  };

  const content = (
    <>
      <PartyRoomNotices roomId={roomId} hostId={view.hostId} />
      {isHost && (view.phase === 'REVEAL' || view.phase === 'VOTING') && (
        <SkipAwayPlayers
          roomId={roomId}
          players={view.players.filter((p) => view.waitingFor.includes(p.id))}
          step={view.phase}
          effect="imposter"
          onSkip={(playerId) => dispatch({ type: 'SKIP', playerId })}
        />
      )}
      {!me && view.phase !== 'SETUP' && (
        <Typography variant="overline" color="text.secondary" display="block" textAlign="center">
          {t('games.imposter.room.table_hint')}
        </Typography>
      )}
      {body()}
    </>
  );
  if (view.phase === 'SETUP') return <SetupLayout>{content}</SetupLayout>;
  return (
    <GameLayout maxWidth="sm">
      <Box sx={{ py: 2 }}>{content}</Box>
    </GameLayout>
  );
};
