import React, { useCallback } from 'react';
import { Box, Tabs, Tab } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useInvitePlayers } from '../../modules/party';
import { usePageTitle } from '../../context/titleContextCore';
import { useWakeLock } from '../../hooks/useWakeLock';
import { GameLayout } from '../../components/Layout/GameLayout';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { GameHelpDialog } from '../../components/common/GameHelp';
import { howToPlayItem } from '../../components/common/howToPlayItem';
import { useKnisterGameState } from './useKnisterGameState';
import { useKnisterHighScore } from './useKnisterHighScore';
import { KnisterBoard } from './components/KnisterBoard';
import { useKnisterHeaderActions } from './useKnisterHeaderActions';
import { KnisterDiceRoller } from './components/KnisterDiceRoller';
import { KnisterNumberBar } from './components/KnisterNumberBar';
import { KnisterNumberPickerModal } from './components/KnisterNumberPickerModal';
import { KnisterPoints } from './components/KnisterPoints';
import { KnisterGameOverModal } from './components/KnisterGameOverModal';
import EditIcon from '@mui/icons-material/EditRounded';
import { usePassAndPlayTurns } from '../../modules/pass-and-play';
import { useIsDesktop, useIsShortLandscape } from '../../hooks/useBreakpoint';
import { canUndoLocal } from './logic/knisterLocal';
import { bestTotal } from './logic/knisterScoring';

// Initialize i18n bundles at module load time to prevent setState side-effects during render

export const KnisterGame: React.FC = () => {
  const { t } = useTranslation();
  usePageTitle(t('games.knister.title'));
  useWakeLock(true);

  const isDesktop = useIsDesktop();
  const shortLandscape = useIsShortLandscape();
  const twoColumns = isDesktop || shortLandscape;
  const game = useKnisterGameState();
  const { state, dispatch } = game;
  const bestScore = state.isGameOver ? bestTotal(state.players) : null;
  const highScore = useKnisterHighScore(bestScore);
  // On this device (no connection): after placing, the cover asks for the next player of this roll.
  const turns = usePassAndPlayTurns({
    players: state.players,
    activeIndex: state.activePlayerIndex,
    onSwitch: useCallback(
      (index: number) => dispatch({ type: 'SWITCH_PLAYER', index }),
      [dispatch],
    ),
    onSetPlayers: useCallback(
      (names: string[]) => dispatch({ type: 'SET_PLAYERS', names }),
      [dispatch],
    ),
    onRenamePlayers: (names) => dispatch({ type: 'RENAME_PLAYERS', names }),
  });

  const { setLegendOpen, setResetDialogOpen } = game;
  const onInvite = useInvitePlayers('knister');
  useKnisterHeaderActions({
    onInvite,
    showDice: game.showDice,
    canUndo: canUndoLocal(state),
    onToggleDice: game.toggleDice,
    onUndo: game.handleUndo,
    onNewGame: useCallback(() => setResetDialogOpen(true), [setResetDialogOpen]),
    onPlayers: turns.openPlayers,
    extra: howToPlayItem(t, () => setLegendOpen(true)),
  });

  return (
    <GameLayout dense maxWidth={isDesktop ? 'lg' : 'md'}>
      {state.players.length > 1 && (
        <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 1 }}>
          <Tabs
            value={state.activePlayerIndex}
            onChange={(_, val: number) => turns.switchTo(val)}
            variant="scrollable"
            scrollButtons="auto"
          >
            {state.players.map((p, idx) => (
              <Tab
                key={p.id}
                label={`${idx + 1}. ${p.name}`}
                // A tap on the open tab renames its player; another tab is opened first.
                {...(idx === state.activePlayerIndex && {
                  icon: <EditIcon sx={{ fontSize: 16 }} />,
                  iconPosition: 'end' as const,
                  title: t('lobby.renamePlayer', { name: p.name }),
                  onClick: () => turns.renamePlayer(idx),
                })}
                sx={{ minHeight: 48, textTransform: 'none', fontWeight: 700 }}
              />
            ))}
          </Tabs>
        </Box>
      )}

      <Box
        data-print-flow
        sx={{
          display: twoColumns ? 'grid' : 'block',
          gridTemplateColumns: isDesktop
            ? 'minmax(320px, 440px) minmax(0, 520px)'
            : shortLandscape
              ? 'minmax(0, 1fr) minmax(0, 300px)'
              : undefined,
          gap: shortLandscape ? 1.5 : 3,
          justifyContent: 'center',
          alignItems: 'start',
          ...(shortLandscape && { maxHeight: 'calc(100dvh - 72px)', overflowY: 'auto' }),
        }}
      >
        <Box>
          {game.showDice && (
            <Box sx={{ display: 'flex', justifyContent: 'center', mb: 1 }}>
              <KnisterDiceRoller
                currentRoll={state.currentRoll}
                rollCount={state.rollCount}
                rollHistory={state.rollHistory}
                onRoll={game.handleRollDice}
                disabled={state.isGameOver}
              />
            </Box>
          )}

          {/* Number selection bar (2 to 12) for custom/physical dice */}
          <Box sx={{ display: 'flex', justifyContent: 'center', mb: { xs: 0.5, sm: 1.5 } }}>
            <KnisterNumberBar
              selectedNumber={game.selectedNumber}
              onSelectNumber={game.setSelectedNumber}
              disabled={state.isGameOver}
            />
          </Box>
        </Box>
        <KnisterBoard
          grid={game.activePlayer.grid}
          currentSum={state.currentRoll ? state.currentRoll.sum : null}
          selectedNumber={game.selectedNumber}
          targetPickerCell={game.pickerTargetCell}
          onCellClick={game.handleCellClick}
          onCellOpenPicker={game.hasActiveSum ? undefined : game.handleOpenPicker}
          disabled={state.isGameOver}
          playerSlot={state.activePlayerIndex}
        />
      </Box>

      <KnisterNumberPickerModal
        open={game.pickerTargetCell !== null}
        targetCell={game.pickerTargetCell}
        onSelectNumber={game.handlePickerSelectNumber}
        onClose={game.closePicker}
      />

      {turns.overlay}

      <GameHelpDialog
        i18nKey="games.knister.help"
        open={game.legendOpen}
        onClose={() => game.setLegendOpen(false)}
      >
        <KnisterPoints />
      </GameHelpDialog>

      <KnisterGameOverModal
        open={game.gameOverModalOpen}
        players={state.players}
        highScore={highScore}
        ownScore={bestScore}
        onNewGame={game.handleNewGame}
        onClose={game.closeGameOverModal}
      />

      <ConfirmDialog
        open={game.resetDialogOpen}
        title={t('games.knister.new_game')}
        message={t('games.knister.new_game_confirm')}
        confirmText={t('games.knister.new_game')}
        confirmColor="warning"
        onConfirm={game.handleNewGame}
        onCancel={() => game.setResetDialogOpen(false)}
      />
    </GameLayout>
  );
};
