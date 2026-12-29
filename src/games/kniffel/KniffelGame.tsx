import React, { useCallback, useMemo, useReducer, useEffect, useState } from 'react';
import { Box, Typography, Button } from '@mui/material';
import InfoIcon from '@mui/icons-material/InfoRounded';
import { useTranslation } from 'react-i18next';
import { useInvitePlayers } from '../../modules/party';
import { usePageTitle } from '../../context/titleContextCore';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { GameLayout } from '../../components/Layout/GameLayout';
import { GameHelpDialog } from '../../components/common/GameHelp';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { useIsDesktop, useIsShortLandscape } from '../../hooks/useBreakpoint';
import { usePassAndPlayTurns } from '../../modules/pass-and-play';

import { kniffelReducer, INITIAL_KNIFFEL_STATE, isBonusTaken } from './logic/kniffelReducer';
import { isSavedKniffelState } from './logic/persistedState';
import { evaluatePossibleScores } from './logic/kniffelScoring';
import type { KniffelCategory } from './logic/types';
import { KniffelBoard } from './components/KniffelBoard';
import { KniffelDiceRoller } from './components/KniffelDiceRoller';
import { useKniffelHeaderActions } from './useKniffelHeaderActions';

export const KniffelGame: React.FC = () => {
  const { t } = useTranslation();
  usePageTitle(t('games.kniffel.title'));

  const [state, dispatch] = useReducer(kniffelReducer, INITIAL_KNIFFEL_STATE, (initial) => {
    const saved = storage.getValidated(
      STORAGE_KEYS.KNIFFEL_CURRENT_GAME,
      isSavedKniffelState,
      null,
    );
    if (saved) {
      return { ...initial, ...saved };
    }
    return initial;
  });

  const [showDice, setShowDice] = useState<boolean>(
    () => storage.get(STORAGE_KEYS.KNIFFEL_SHOW_DICE, 'true') === 'true',
  );
  const isDesktop = useIsDesktop();
  const shortLandscape = useIsShortLandscape();
  const sideBySide = (isDesktop || shortLandscape) && showDice;
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    storage.setJson(STORAGE_KEYS.KNIFFEL_CURRENT_GAME, state);
  }, [state]);

  useEffect(() => {
    storage.set(STORAGE_KEYS.KNIFFEL_SHOW_DICE, String(showDice));
  }, [showDice]);

  const handleRollDice = (newDice: number[]) => {
    dispatch({ type: 'ROLL_DICE', dice: newDice });
  };

  const handleToggleHold = (index: number) => {
    dispatch({ type: 'TOGGLE_HOLD_DIE', index });
  };

  const handleScoreCategory = (category: KniffelCategory, score: number) => {
    dispatch({ type: 'SCORE_CATEGORY', category, score });
  };

  const possibleScores = evaluatePossibleScores(state.dice);

  // On this device (no connection): the turn moves on after scoring, the cover asks for the next player.
  const turns = usePassAndPlayTurns({
    players: state.players,
    activeIndex: state.activePlayerIndex,
    onSwitch: useCallback((index: number) => dispatch({ type: 'SWITCH_PLAYER', index }), []),
    onSetPlayers: useCallback((names: string[]) => dispatch({ type: 'SET_PLAYERS', names }), []),
    onRenamePlayers: (names) => dispatch({ type: 'RENAME_PLAYERS', names }),
  });

  const onInvite = useInvitePlayers('kniffel');
  useKniffelHeaderActions({
    onInvite,
    showDice,
    canUndo: !!state.moveHistory && state.moveHistory.length > 0,
    onToggleDice: useCallback(() => setShowDice((prev) => !prev), []),
    onUndo: useCallback(() => dispatch({ type: 'UNDO_MOVE' }), []),
    onNewGame: useCallback(() => setResetDialogOpen(true), []),
    onPlayers: turns.openPlayers,
    extra: useMemo(
      () => ({
        label: t('games.kniffel.help.title'),
        icon: <InfoIcon />,
        action: () => setHelpOpen(true),
      }),
      [t],
    ),
  });

  return (
    <GameLayout dense maxWidth={isDesktop ? false : 'md'}>
      <Box
        data-print-flow
        sx={{
          ...(isDesktop && { width: '100%', maxWidth: 1000, mx: 'auto' }),
          ...(sideBySide && {
            display: 'grid',
            gridTemplateColumns: shortLandscape
              ? 'minmax(200px, 280px) minmax(0, 1fr)'
              : 'minmax(260px, 340px) minmax(0, 1fr)',
            gap: shortLandscape ? 1 : 2,
            alignItems: 'start',
          }),
        }}
      >
        {/* Dice Roller (sticky left column on desktop). Not on paper: the sheet needs the room. */}
        {showDice && (
          <Box
            sx={{
              position: sideBySide ? 'sticky' : 'static',
              top: 8,
              zIndex: 3,
              displayPrint: 'none',
            }}
          >
            <KniffelDiceRoller
              dice={state.dice}
              heldDice={state.heldDice}
              rollCount={state.rollCount}
              onRoll={handleRollDice}
              onToggleHold={handleToggleHold}
              disabled={state.isGameOver || isBonusTaken(state)}
            />
          </Box>
        )}

        {/* Score Board */}
        <Box
          data-print-flow
          sx={{
            minWidth: 0,
            ...(shortLandscape && {
              maxHeight: { xs: 'calc(100dvh - 72px)', sm: 'calc(100dvh - 97px)' },
              overflowY: 'auto',
            }),
          }}
        >
          <KniffelBoard
            players={state.players}
            activePlayerIndex={state.activePlayerIndex}
            possibleScores={possibleScores}
            rollCount={state.rollCount}
            onScoreCategory={handleScoreCategory}
            onSwitchPlayer={turns.switchTo}
            onRenamePlayer={turns.renamePlayer}
            disabled={state.isGameOver}
            showDice={showDice}
          />
        </Box>
      </Box>

      {/* Game Over Message */}
      {state.isGameOver && (
        <Box sx={{ mt: 3, textAlign: 'center' }}>
          <Typography variant="h5" color="primary" fontWeight="bold">
            {t('games.kniffel.game_over')}
          </Typography>
          <Button
            variant="contained"
            color="primary"
            onClick={() => dispatch({ type: 'NEW_GAME' })}
            sx={{ mt: 2 }}
          >
            {t('games.kniffel.play_again')}
          </Button>
        </Box>
      )}

      {turns.overlay}

      <GameHelpDialog
        i18nKey="games.kniffel.help"
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
      />

      {/* Reset confirmation modal */}
      <ConfirmDialog
        open={resetDialogOpen}
        title={t('games.kniffel.new_game')}
        message={t('games.kniffel.new_game_confirm')}
        confirmText={t('games.kniffel.new_game')}
        onConfirm={() => {
          dispatch({ type: 'NEW_GAME' });
          setResetDialogOpen(false);
        }}
        onCancel={() => setResetDialogOpen(false)}
        confirmColor="warning"
      />
    </GameLayout>
  );
};
