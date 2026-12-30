import React, { useState, useCallback, useEffect } from 'react';
import { defaultPlayerNames } from '../../lib/defaultPlayerName';
import { Box, Button } from '@mui/material';
import ReplayIcon from '@mui/icons-material/ReplayRounded';
import GroupAddRoundedIcon from '@mui/icons-material/GroupAddRounded';
import { useTranslation } from 'react-i18next';
import { GameSetup } from './components/GameSetup';
import { HandoverView } from './components/HandoverView';
import { GameTimer } from './components/GameTimer';
import { VotingView } from './components/VotingView';
import { ImposterResult } from './components/ImposterResult';
import { useImposterGameState } from './hooks/useImposterGameState';
import { roundResult } from './logic/roundResult';
import { useImposterDb } from './hooks/useImposterDb';
import { ImposterDbGate } from './components/ImposterDbGate';
import { useScreenFocus } from '../../components/Layout/useScreenFocus';
import { usePageTitle } from '../../context/titleContextCore';
import { useHeaderLayout } from '../../context/headerLayoutContextCore';
import { useWakeLock } from '../../hooks/useWakeLock';
import { useLobbyPlayers } from '../../modules/player-management';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { GameHelpDialog } from '../../components/common/GameHelp';
import { howToPlayItem } from '../../components/common/howToPlayItem';
import { SavedRoundCard } from '../../components/games/SavedRoundCard';
import { GameLayout } from '../../components/Layout/GameLayout';
import { SetupLayout } from '../../components/Layout/SetupLayout';
import { useInvitePlayers } from '../../modules/party';

export const ImposterGame: React.FC = () => {
  const { t, i18n } = useTranslation();

  // Set the game title in the header
  usePageTitle(t('games.imposter.title'));

  const {
    players: lobbyPlayers,
    addPlayer,
    removePlayer,
    renamePlayer,
  } = useLobbyPlayers({
    shared: true,
    storageKey: STORAGE_KEYS.IMPOSTER_SETUP_PLAYERS,
    defaultPlayers: defaultPlayerNames(3),
    minPlayers: 3,
    maxPlayers: 20,
  });

  const db = useImposterDb();

  // The rules open by themselves until they have been closed once on this device.
  const [infoOpen, setInfoOpen] = useState(
    () => storage.get(STORAGE_KEYS.IMPOSTER_SEEN_INFO) !== 'true',
  );

  // Rules / info live in the global header, not floating over the phase content.
  const { setMenuItems } = useHeaderLayout();
  const onInvite = useInvitePlayers('imposter');
  useEffect(() => {
    setMenuItems([
      {
        label: t('party.invite_players'),
        icon: <GroupAddRoundedIcon />,
        action: onInvite,
      },
      howToPlayItem(t, () => setInfoOpen(true), { showAlways: true }),
    ]);
    return () => setMenuItems([]);
  }, [t, setMenuItems, onInvite]);

  const handleCloseInfo = useCallback(() => {
    setInfoOpen(false);
    storage.set(STORAGE_KEYS.IMPOSTER_SEEN_INFO, 'true');
  }, []);

  const {
    gameState,
    isWaiting,
    continueRound,
    startGame,
    nextRound,
    nextHandover,
    saveClock,
    goToVoting,
    handleKick,
    resetGame,
  } = useImposterGameState(lobbyPlayers, i18n.language);

  useWakeLock(gameState.phase !== 'LOBBY');
  useScreenFocus(isWaiting ? 'saved' : `${gameState.phase}-${gameState.currentPlayerIndex}`);

  const renderPhase = () => {
    if (isWaiting) return <SavedRoundCard onContinue={continueRound} onNewRound={resetGame} />;
    switch (gameState.phase) {
      case 'LOBBY':
        return (
          <ImposterDbGate db={db}>
            <GameSetup
              players={lobbyPlayers}
              onAddPlayer={addPlayer}
              onRemovePlayer={removePlayer}
              onRenamePlayer={renamePlayer}
              onStartGame={startGame}
            />
          </ImposterDbGate>
        );
      case 'HANDOVER': {
        const currentPlayer = gameState.players[gameState.currentPlayerIndex];
        return (
          <HandoverView
            key={currentPlayer.id}
            playerName={currentPlayer.name}
            isImposter={currentPlayer.isImposter}
            word={gameState.selectedWord || ''}
            hint={gameState.selectedHint || ''}
            onConfirmed={nextHandover}
          />
        );
      }
      case 'TIMER':
        return (
          <GameTimer
            timerLength={gameState.timerLength}
            clock={{ left: gameState.remainingTime, paused: gameState.isPaused }}
            onClock={saveClock}
            onTimeUp={goToVoting}
            onEndEarly={goToVoting}
          />
        );
      case 'VOTING':
        return <VotingView players={gameState.players} onSelectPlayer={handleKick} />;
      case 'RESULT':
        return (
          <ImposterResult players={gameState.players} result={roundResult(gameState)}>
            <Button
              variant="contained"
              size="large"
              startIcon={<ReplayIcon />}
              onClick={() => void nextRound()}
            >
              {t('games.imposter.result.next_round')}
            </Button>
            <Button size="large" onClick={resetGame}>
              {t('games.imposter.result.change_setup')}
            </Button>
          </ImposterResult>
        );
      default:
        return null;
    }
  };

  return (
    <>
      {gameState.phase === 'LOBBY' && !isWaiting ? (
        <SetupLayout>{renderPhase()}</SetupLayout>
      ) : (
        <GameLayout maxWidth="sm">
          <Box sx={{ py: 2 }}>{renderPhase()}</Box>
        </GameLayout>
      )}
      <GameHelpDialog i18nKey="games.imposter.info" open={infoOpen} onClose={handleCloseInfo} />
    </>
  );
};
