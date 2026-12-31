import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useInvitePlayers } from '../../modules/party';
import { usePageTitle } from '../../context/titleContextCore';
import { useWakeLock } from '../../hooks/useWakeLock';
import { getSheetDefinition } from './logic/sheetDefinitions';
import { GameLayout } from '../../components/Layout/GameLayout';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { QwixxSheet } from './components/QwixxSheet';
import { QwixxDiceRoller } from './components/QwixxDiceRoller';
import { QwixxRulesDialog } from './components/QwixxRulesDialog';
import { QwixxSheetSelector } from './components/QwixxSheetSelector';
import { QwixxSheetChips } from './components/QwixxSheetChips';
import { useQwixxState } from './useQwixxState';
import { useQwixxHeaderActions } from './useQwixxHeaderActions';
import { useQwixxLocalTable } from './useQwixxLocalTable';
import { QwixxTableBar, QwixxTableSwitch } from './components/QwixxTableBar';
import { QwixxTableEnd } from './components/QwixxTableEnd';
import { LocalPlayersDialog } from '../../modules/pass-and-play';
import { useIsShortLandscape } from '../../hooks/useBreakpoint';

// Initialize i18n bundles at module load time to prevent setState side-effects during render

export const QwixxGame: React.FC = () => {
  const { t } = useTranslation();
  usePageTitle(t('games.qwixx.title'));
  useWakeLock(true);

  const game = useQwixxState();
  const { state } = game;
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [sheetSelectorOpen, setSheetSelectorOpen] = useState(false);
  const currentSheetDef = getSheetDefinition(state.mySheet.sheetType || 'classic');
  const { showDice, setShowDice } = game;
  // Phone held sideways: the dice sit in the score column beside the sheet, not above it.
  const sideBySide = useIsShortLandscape();
  // On this device (no connection): a sheet per player, passed on with "<name> fertig".
  const table = useQwixxLocalTable(state.mySheet, game.loadSheet);
  const [playersOpen, setPlayersOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const onInvite = useInvitePlayers('qwixx');
  useQwixxHeaderActions({
    onInvite,
    showDice,
    onToggleDice: useCallback(() => setShowDice(!showDice), [setShowDice, showDice]),
    onNewGame: useCallback(() => setResetDialogOpen(true), []),
    onPlayers: useCallback(() => setPlayersOpen(true), [setPlayersOpen]),
    onRules: useCallback(() => setRulesOpen(true), [setRulesOpen]),
  });

  const dice = game.showDice && (
    <QwixxDiceRoller
      dice={state.dice}
      isRolling={state.isRolling}
      onRoll={game.roll}
      onDieClick={game.clickDie}
      selectedDie={game.selectedDie}
      maxDieValue={state.mySheet.sheetType === 'longo' ? 8 : 6}
      removedDice={game.removedDice}
    />
  );

  return (
    <GameLayout dense maxWidth="md">
      <QwixxTableEnd table={table} />
      <QwixxTableBar table={table} />
      {!sideBySide && dice}

      <QwixxSheet
        sheet={state.mySheet}
        onCrossNumber={game.crossNumber}
        onLockRow={game.lockRow}
        onUnlockRow={game.unlockRow}
        onAddMiss={game.addMiss}
        onRemoveMiss={game.removeMiss}
        highlightedNumbers={game.highlightedNumbers}
        aside={dice}
        sheetChips={
          <QwixxSheetChips
            sheetName={t(currentSheetDef.nameKey)}
            onOpenSheetSelector={() => setSheetSelectorOpen(true)}
            onPickRandomSheet={game.pickRandomSheet}
          />
        }
      />

      <QwixxTableSwitch table={table} />

      <ConfirmDialog
        open={resetDialogOpen}
        title={t('games.qwixx.new_game')}
        message={t('games.qwixx.reset_confirm')}
        confirmText={t('games.qwixx.reset_action')}
        confirmColor="error"
        onCancel={() => setResetDialogOpen(false)}
        onConfirm={() => {
          if (!table.newGame()) game.resetGame();
          setResetDialogOpen(false);
        }}
      />

      <LocalPlayersDialog
        open={playersOpen}
        names={table.names}
        onApply={(names) => {
          setPlayersOpen(false);
          table.setPlayers(names);
        }}
        onRename={(names) => {
          setPlayersOpen(false);
          table.renamePlayers(names);
        }}
        onClose={() => setPlayersOpen(false)}
      />

      <QwixxRulesDialog
        open={rulesOpen}
        sheetType={state.mySheet.sheetType || 'classic'}
        presetIndex={state.mySheet.presetIndex ?? 0}
        onClose={() => setRulesOpen(false)}
      />

      <QwixxSheetSelector
        open={sheetSelectorOpen}
        currentSheetType={state.mySheet.sheetType}
        onSelectSheet={game.selectSheet}
        onClose={() => setSheetSelectorOpen(false)}
      />
    </GameLayout>
  );
};
