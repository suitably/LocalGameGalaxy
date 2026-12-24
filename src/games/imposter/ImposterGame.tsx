import React, { useState, useCallback, useEffect } from 'react';
import { defaultPlayerNames } from '../../lib/defaultPlayerName';
import { Box } from '@mui/material';
import InfoOutlinedIcon from '@mui/icons-material/InfoRounded';
import GroupAddRoundedIcon from '@mui/icons-material/GroupAddRounded';
import { useTranslation } from 'react-i18next';
import { GameSetup } from './components/GameSetup';
import { HandoverView } from './components/HandoverView';
import { GameTimer } from './components/GameTimer';
import { VotingView } from './components/VotingView';
import { GameInfoDialog } from './components/GameInfoDialog';
import { ImposterResultView } from './components/ImposterResultView';
import { useImposterGameState } from './hooks/useImposterGameState';
import { seedImposterDatabase } from './logic/dbSeeder';
import { usePageTitle } from '../../context/titleContextCore';
import { useHeaderLayout } from '../../context/headerLayoutContextCore';
import { useWakeLock } from '../../hooks/useWakeLock';
import { useLobbyPlayers } from '../../modules/player-management';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { SavedRoundCard } from '../../components/games/SavedRoundCard';
import { LoadingState } from '../../components/common/LoadingState';
import { GameLayout } from '../../components/Layout/GameLayout';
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

  const [isDbReady, setIsDbReady] = useState(false);

  // Initialize database
  useEffect(() => {
    const initDb = async () => {
      await seedImposterDatabase();
      setIsDbReady(true);
    };
    initDb();
  }, []);

  const [infoOpen, setInfoOpen] = useState(false);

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
      {
        label: t('common.a11y.info'),
        icon: <InfoOutlinedIcon />,
        action: () => setInfoOpen(true),
        showAlways: true,
      },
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
    nextHandover,
    saveClock,
    goToVoting,
    handleKick,
    resetGame,
  } = useImposterGameState(lobbyPlayers, i18n.language);

  useWakeLock(gameState.phase !== 'LOBBY');

  const renderPhase = () => {
    if (isWaiting) return <SavedRoundCard onContinue={continueRound} onNewRound={resetGame} />;
    switch (gameState.phase) {
      case 'LOBBY':
        if (!isDbReady) {
          return <LoadingState />;
        }
        return (
          <GameSetup
            players={lobbyPlayers}
            onAddPlayer={addPlayer}
            onRemovePlayer={removePlayer}
            onRenamePlayer={renamePlayer}
            onStartGame={startGame}
          />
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
          <ImposterResultView
            players={gameState.players}
            winner={gameState.winner}
            onPlayAgain={resetGame}
          />
        );
      default:
        return null;
    }
  };

  return (
    <GameLayout maxWidth="sm">
      <Box sx={{ py: 2 }}>{renderPhase()}</Box>
      <GameInfoDialog open={infoOpen} onClose={handleCloseInfo} />
    </GameLayout>
  );
};
