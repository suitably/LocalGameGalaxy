import React from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useScreenFocus } from '../../components/Layout/useScreenFocus';
import { useWakeLock } from '../../hooks/useWakeLock';
import {
  useFollowPartyLobby,
  PartyRoomConnecting,
  PartyRoomNotices,
  SkipAwayPlayers,
} from '../../modules/party';
import { getGarticRoundTask, getGarticWaitingFor, isPlayingGartic } from './garticEngine';
import { GarticPromptStep } from './components/GarticPromptStep';
import { GarticDrawingStep } from './components/GarticDrawingStep';
import { GarticGuessingStep } from './components/GarticGuessingStep';
import { GarticAlbumReveal } from './components/GarticAlbumReveal';
import { GarticWaitingStatus } from './components/GarticWaitingStatus';
import { GarticStatusChips } from './components/GarticStatusChips';
import { GarticSpectatorView } from './components/GarticSpectatorView';
import { useGarticGameState } from './hooks/useGarticGameState';
import { useGarticHeader } from './hooks/useGarticHeader';

interface GarticPhoneGameProps {
  onBackToMenu?: () => void;
  initialRoomId?: string;
}

export const GarticPhoneGame: React.FC<GarticPhoneGameProps> = ({
  onBackToMenu,
  initialRoomId,
}) => {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const {
    gameState,
    roomId,
    myPlayerId,
    myPlayerName,
    myPlayer,
    isHost,
    taskType,
    previousStep,
    hasSubmitted,
    submitStep,
    restartGame,
    skipPlayer,
    isPartyHost,
    updateRevealState,
    endGame,
  } = useGarticGameState({ initialRoomId });
  // The host ended the round: everyone follows back once the party reopens its lobby.
  useFollowPartyLobby(roomId);
  const handleBack = onBackToMenu || (() => navigate(roomId ? `/party?room=${roomId}` : '/party'));

  // A guest before the host's first state: nothing of the game is known yet (#2210).
  const connecting = gameState.players.length === 0;
  // Not in the game (watching, or joined after the deal): follow a player's round (#659).
  const playing = gameState.phase !== 'reveal' && gameState.phase !== 'finished';
  useWakeLock(playing && gameState.phase !== 'lobby');
  useScreenFocus(`${gameState.phase}-${gameState.roundIndex}-${hasSubmitted}`);
  const spectating = !myPlayer && playing && !connecting;
  // Joined after the start: no book, so wait for the next game (the album is shown to them too).
  const waitingForNextGame = !!myPlayer && playing && !isPlayingGartic(gameState, myPlayer.id);

  const handleEndGame = () => {
    endGame();
    handleBack();
  };
  const headerDialogs = useGarticHeader({
    roomId,
    isHost,
    onBack: handleBack,
    onEndGame: handleEndGame,
  });

  return (
    <Box
      sx={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.default',
        overflow: 'hidden',
        flex: 1,
        minHeight: 0,
      }}
    >
      {/* The connecting screen has its own notices and the way back to the room. */}
      {!connecting && <PartyRoomNotices roomId={roomId} hostId={gameState.hostId} />}

      {isPartyHost && (
        <SkipAwayPlayers
          roomId={roomId}
          players={getGarticWaitingFor(gameState)}
          step={String(gameState.roundIndex)}
          effect="gartic"
          onSkip={skipPlayer}
        />
      )}

      {/* The album show names its album itself; the screen belongs to the album (#880). */}
      {playing && !connecting && (
        <GarticStatusChips
          playerName={myPlayer?.name || myPlayerName}
          task={getGarticRoundTask(gameState, myPlayerId)?.task ?? null}
          roundIndex={gameState.roundIndex}
          totalRounds={gameState.totalRounds}
        />
      )}

      {/* Main Game Screen */}
      <Box
        sx={{
          flexGrow: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          p: { xs: 0.5, sm: 1 },
          // The album reveal owns its own scroll container, so only the other steps scroll here.
          overflow:
            taskType === 'drawing' ||
            taskType === 'guessing' ||
            gameState.phase === 'reveal' ||
            gameState.phase === 'finished'
              ? 'hidden'
              : 'auto',
        }}
      >
        {connecting ? (
          <PartyRoomConnecting label={t('gartic.roomConnecting')} roomId={roomId} />
        ) : spectating ? (
          <GarticSpectatorView state={gameState} />
        ) : waitingForNextGame ? (
          <Typography color="text.secondary" textAlign="center" sx={{ px: 2, py: 3 }}>
            {t('gartic.waitingNextGame')}
          </Typography>
        ) : hasSubmitted && gameState.phase !== 'reveal' && gameState.phase !== 'finished' ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: { xs: 1, sm: 3 } }}>
            <GarticWaitingStatus state={gameState} myPlayerId={myPlayer?.id || myPlayerId} />
          </Box>
        ) : (
          <>
            {taskType === 'prompt' && (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: { xs: 1, sm: 3 } }}>
                <GarticPromptStep
                  playerName={myPlayer?.name || myPlayerName}
                  onSubmitPrompt={submitStep}
                />
              </Box>
            )}

            {taskType === 'drawing' && previousStep && (
              <GarticDrawingStep
                promptText={previousStep.content}
                draft={{
                  gameId: `${roomId}:${gameState.id}`,
                  // "Play again" keeps the game's id and starts at the first round
                  turn: `${gameState.roundIndex}:${previousStep.timestamp}`,
                  playerId: myPlayerId,
                }}
                onSubmitDrawing={submitStep}
              />
            )}

            {taskType === 'guessing' && previousStep && (
              <GarticGuessingStep canvasData={previousStep.content} onSubmitGuess={submitStep} />
            )}

            {(gameState.phase === 'reveal' || gameState.phase === 'finished') && (
              <GarticAlbumReveal
                state={gameState}
                isHost={isHost}
                onRevealStateChange={updateRevealState}
                onRestartGame={restartGame}
              />
            )}
          </>
        )}
      </Box>
      {headerDialogs}
    </Box>
  );
};
