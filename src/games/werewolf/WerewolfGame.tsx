import React, { useEffect, useState } from 'react';
import { Box } from '@mui/material';
import { MAX_PLAYERS, MIN_PLAYERS } from './logic/setupRules';
import type { Player } from './logic/types';
import { GameSetup } from './components/GameSetup';
import { RoleReveal } from './components/RoleReveal';
import { NightPhase } from './components/NightPhase';
import { DayPhase } from './components/DayPhase';
import { VotingPhase } from './components/VotingPhase';
import { GameOver } from './components/GameOver';
import { PlayerRoles } from './components/PlayerRoles';
import { HunterShotView } from './components/HunterShotView';
import { ContinueGameDialog } from './components/ContinueGameDialog';
import { GameHelpDialog } from '../../components/common/GameHelp';
import { invitePlayersItem } from '../../components/common/headerItems';
import { howToPlayItem } from '../../components/common/howToPlayItem';
import { useTranslation } from 'react-i18next';
import { useScreenFocus } from '../../components/Layout/useScreenFocus';
import { usePageTitle } from '../../context/titleContextCore';
import { SetupLayout } from '../../components/Layout/SetupLayout';
import { WerewolfGameProvider } from './context/WerewolfGameContext';
import { useWerewolfGame } from './context/werewolfGameContextCore';
import { useWakeLock } from '../../hooks/useWakeLock';
import { defaultPlayerNames } from '../../lib/defaultPlayerName';
import { safeBottomPlus } from '../../lib/safeArea';
import { STORAGE_KEYS } from '../../lib/storage';
import { useHeaderLayout } from '../../context/headerLayoutContextCore';
import { useInvitePlayers } from '../../modules/party';
import { useLobbyPlayers } from '../../modules/player-management';

const WerewolfGameContent: React.FC = () => {
  const { t } = useTranslation();
  usePageTitle(t('games.werewolf.title'));

  const { setMenuItems } = useHeaderLayout();
  const onInvite = useInvitePlayers('werewolf');
  const [helpOpen, setHelpOpen] = useState(false);
  useEffect(() => {
    setMenuItems([
      invitePlayersItem(t, onInvite),
      howToPlayItem(t, () => setHelpOpen(true), { showAlways: true }),
    ]);
    return () => setMenuItems([]);
  }, [t, setMenuItems, onInvite]);

  const {
    gameState,
    showContinueDialog,
    savedGameInfo,
    handleContinueGame,
    handleNewGame,
    startGame,
    nextPhase,
    killPlayer,
    resetGame,
    saveCustomRoles,
    executeNightAction,
    setNightTurn,
    executeHunterShot,
  } = useWerewolfGame();

  const lobby = useLobbyPlayers({
    shared: true,
    storageKey: STORAGE_KEYS.WEREWOLF_SETUP_PLAYERS,
    defaultPlayers: defaultPlayerNames(MIN_PLAYERS),
    minPlayers: MIN_PLAYERS,
    maxPlayers: MAX_PLAYERS,
  });

  useWakeLock(gameState.phase !== 'SETUP');
  useScreenFocus(gameState.phase);

  return (
    <>
      <ContinueGameDialog
        open={showContinueDialog}
        savedGameInfo={savedGameInfo}
        onContinue={handleContinueGame}
        onNewGame={handleNewGame}
      />

      <GameHelpDialog
        i18nKey="games.werewolf.help"
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
      />

      {gameState.phase === 'SETUP' ? (
        <SetupLayout>
          <GameSetup
            players={lobby.players}
            customRoles={gameState.customRoles}
            onAddPlayer={lobby.addPlayer}
            onRemovePlayer={lobby.removePlayer}
            onRenamePlayer={lobby.renamePlayer}
            onStartGame={(roles) =>
              startGame(
                roles,
                lobby.players.map((p) => p.name),
              )
            }
            onSaveCustomRoles={saveCustomRoles}
          />
        </SetupLayout>
      ) : (
        <Box
          sx={{
            p: 2,
            pb: safeBottomPlus(16),
            height: '100%',
            overflow: 'auto',
          }}
        >
          {gameState.phase === 'ROLE_REVEAL' && (
            <RoleReveal
              players={gameState.players}
              customRoles={gameState.customRoles}
              onComplete={nextPhase}
            />
          )}

          {gameState.phase === 'NIGHT' && (
            <NightPhase
              players={gameState.players}
              customRoles={gameState.customRoles}
              round={gameState.round}
              nightActionLog={gameState.nightActionLog}
              turn={gameState.nightTurn}
              onNextPhase={nextPhase}
              onNightAction={executeNightAction}
              onTurn={setNightTurn}
            />
          )}

          {gameState.phase === 'DAY' && (
            <DayPhase
              players={gameState.players}
              round={gameState.round}
              customRoles={gameState.customRoles}
              onNextPhase={nextPhase}
              removedPlayerIds={gameState.players
                .filter((p: Player) => !p.isAlive && gameState.nightActionLog.includes(p.id))
                .map((p: Player) => p.id)}
              nightDecisions={gameState.nightDecisions}
            />
          )}

          {gameState.phase === 'VOTING' && (
            <VotingPhase
              players={gameState.players}
              round={gameState.round}
              onVote={killPlayer}
              onSkipVote={nextPhase}
            />
          )}

          {gameState.phase === 'HUNTER_SHOT' && (
            <HunterShotView
              hunter={gameState.players.find(
                (p: Player) => p.id === gameState.pendingHunterIds[0],
              )!}
              players={gameState.players}
              customRoles={gameState.customRoles}
              onShot={executeHunterShot}
              onSkip={() => executeHunterShot('')}
            />
          )}

          {gameState.phase === 'GAME_OVER' && gameState.winner && (
            <GameOver
              winner={gameState.winner}
              customRoles={gameState.customRoles}
              onPlayAgain={resetGame}
            >
              <PlayerRoles
                players={gameState.players}
                roles={Object.fromEntries(
                  gameState.players.map((p: Player) => [p.id, p.role ?? 'VILLAGER']),
                )}
                customRoles={gameState.customRoles}
              />
            </GameOver>
          )}
        </Box>
      )}
    </>
  );
};

export const WerewolfGame: React.FC = () => {
  return (
    <WerewolfGameProvider>
      <WerewolfGameContent />
    </WerewolfGameProvider>
  );
};
