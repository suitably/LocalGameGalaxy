import React, { useEffect, useState } from 'react';
import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  InvitePlayersButton,
  PartyRoomConnecting,
  PartyRoomNotices,
  useFollowPartyLobby,
  SkipAwayPlayers,
} from '../../../modules/party';
import { usePageTitle } from '../../../context/titleContextCore';
import { useHeaderLayout } from '../../../context/headerLayoutContextCore';
import { useWakeLock } from '../../../hooks/useWakeLock';
import { useGuessArtRoom } from '../hooks/useGuessArtRoom';
import { useGuessArtHeaderTitle } from '../hooks/useGuessArtHeaderTitle';
import { GuessArtRoundBody } from './GuessArtRoundBody';
import { RoundSuccessModal } from './RoundSuccessModal';
import { GuessArtSpectatorView } from './GuessArtSpectatorView';
import { LoadingState } from '../../../components/common/LoadingState';

/** GuessArt played live in a party room: the room's players take turns, no names or links. */
export const GuessArtRoomGame: React.FC<{ roomId: string; language: string }> = ({
  roomId,
  language,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  usePageTitle(t('games.guessart.title'));
  const { setHomeAction, setCustomHeaderActions } = useHeaderLayout();
  useFollowPartyLobby(roomId);
  useWakeLock(true);
  const live = useGuessArtRoom(roomId, language, false);
  const [dismissedRound, setDismissedRound] = useState(0);
  const { game, round, completed } = live.state;
  useGuessArtHeaderTitle(game, round, live.isDrawer || live.isGuesser);

  // Header back arrow = lobby; the game goes on while this device visits it (#657).
  useEffect(() => {
    setHomeAction(() => navigate(`/party?room=${roomId}`));
    setCustomHeaderActions(<InvitePlayersButton game="guessart" variant="icon" />);
    return () => {
      setHomeAction(null);
      setCustomHeaderActions(null);
    };
  }, [navigate, roomId, setHomeAction, setCustomHeaderActions]);

  const showSuccess = Boolean(completed && completed.roundNumber > dismissedRound);
  const waiting = !live.synced || !game || !round;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%' }}>
      <Box sx={{ flexGrow: 1, minHeight: 0, display: 'flex', flexDirection: 'column', p: 1 }}>
        {/* The connecting screen has its own notices. */}
        {live.synced && <PartyRoomNotices roomId={roomId} hostId={live.state.hostId} />}
        {live.isHost && !waiting && (
          <SkipAwayPlayers
            roomId={roomId}
            players={game.players.filter((p) => p.id === live.actorId)}
            step={`${round.roundNumber}:${game.status}`}
            effect="guessart"
            onSkip={live.skipPlayer}
          />
        )}
        {!live.synced ? (
          <PartyRoomConnecting label={t('guessart.roomConnecting')} roomId={roomId} />
        ) : waiting ? (
          // The host deals as soon as two players are here.
          <LoadingState label={t('lobby.minPlayers', { min: 2 })} />
        ) : !game.players.some((p) => p.id === live.myId) ? (
          <GuessArtSpectatorView game={game} round={round} />
        ) : (
          <GuessArtRoundBody
            game={game}
            round={round}
            gameLoading={false}
            isHost={false}
            roomPlayerId={live.myId}
            draftScope={`${roomId}:${game.createdAt}`}
            isCurrentDrawerLocal={live.isDrawer}
            isCurrentGuesserLocal={live.isGuesser}
            onSelectWord={live.selectWord}
            onSubmitDrawing={live.submitDrawing}
            onSubmitGuess={live.submitGuess}
            onRequestHint={live.requestHint}
          />
        )}
      </Box>

      <RoundSuccessModal
        open={showSuccess}
        word={completed?.word ?? ''}
        originalWord={completed?.originalWord}
        originalLanguage={completed?.originalLang}
        roundNumber={completed?.roundNumber ?? 1}
        guessesCount={completed?.guessesCount ?? 0}
        guesses={completed?.guesses ?? []}
        drawerName={completed?.drawerName}
        guesserName={completed?.guesserName}
        language={language}
        onNextRound={() => setDismissedRound(completed?.roundNumber ?? 0)}
      />
    </Box>
  );
};
