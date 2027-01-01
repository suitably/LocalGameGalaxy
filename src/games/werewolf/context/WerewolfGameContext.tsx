import React, { useReducer, useEffect, useState, useMemo, useCallback } from 'react';
import { gameReducer } from '../logic/gameReducer';
import { INITIAL_STATE } from '../logic/types';
import type { Role, RoleDefinition, NightAction, NightTurn, PlayerId } from '../logic/types';
import { useGameStatePersistence, type SavedGameInfo } from '../hooks/useGameStatePersistence';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { generateUUID } from '../../../lib/uuid';
import { isArray, isCustomRole } from '../logic/persistedSetup';
import { WerewolfGameContext, type WerewolfContextType } from './werewolfGameContextCore';

export const WerewolfGameProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { saveGameState, loadGameState, getSavedGameInfo, clearSavedGame, hasSavedGame } =
    useGameStatePersistence();

  // A saved game asks "continue?" first; without one the game is ready on the first render
  const [showContinueDialog, setShowContinueDialog] = useState(hasSavedGame);
  const [savedGameInfo] = useState<SavedGameInfo | null>(getSavedGameInfo);
  const [isInitialized, setIsInitialized] = useState(() => !hasSavedGame());

  // The custom roles are there on the first render; the players come with the start of a game
  const [gameState, dispatch] = useReducer(gameReducer, INITIAL_STATE, (initial) => {
    try {
      const rawRoles = storage.getValidated(STORAGE_KEYS.WEREWOLF_CUSTOM_ROLES, isArray, null);
      const savedCustomRoles = rawRoles && rawRoles.filter(isCustomRole);
      return {
        ...initial,
        ...(savedCustomRoles ? { customRoles: savedCustomRoles } : {}),
      };
    } catch {
      return initial;
    }
  });

  // Save game state whenever it changes (after initialization)
  useEffect(() => {
    if (isInitialized) {
      saveGameState(gameState);
    }
  }, [gameState, isInitialized, saveGameState]);

  const handleContinueGame = useCallback(() => {
    const savedState = loadGameState();
    if (savedState) {
      dispatch({ type: 'RESTORE_STATE', state: savedState });
    }
    setShowContinueDialog(false);
    setIsInitialized(true);
  }, [loadGameState]);

  const handleNewGame = useCallback(() => {
    clearSavedGame();
    setShowContinueDialog(false);
    setIsInitialized(true);
  }, [clearSavedGame]);

  const startGame = useCallback((roles: Role[], names: string[]) => {
    const players = names.map((name) => ({ id: generateUUID(), name }));
    dispatch({ type: 'START_GAME', roles, players });
  }, []);

  const nextPhase = useCallback(() => {
    dispatch({ type: 'NEXT_PHASE' });
  }, []);

  const killPlayer = useCallback((id: PlayerId) => {
    dispatch({ type: 'KILL_PLAYER', id });
  }, []);

  const resetGame = useCallback(() => {
    dispatch({ type: 'RESET_GAME' });
  }, []);

  const saveCustomRoles = useCallback((roles: RoleDefinition[]) => {
    dispatch({ type: 'SAVE_CUSTOM_ROLES', roles });
    storage.setJson(STORAGE_KEYS.WEREWOLF_CUSTOM_ROLES, roles);
  }, []);

  const executeNightAction = useCallback((action: NightAction, role: Role, ability?: number) => {
    dispatch({ type: 'NIGHT_ACTION', action, role, ability });
  }, []);

  const setNightTurn = useCallback((turn: NightTurn) => {
    dispatch({ type: 'NIGHT_TURN', turn });
  }, []);

  const executeHunterShot = useCallback((targetId: string) => {
    dispatch({ type: 'HUNTER_SHOT', targetId });
  }, []);

  const value = useMemo<WerewolfContextType>(
    () => ({
      gameState,
      dispatch,
      isInitialized,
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
    }),
    [
      gameState,
      isInitialized,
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
    ],
  );

  return <WerewolfGameContext.Provider value={value}>{children}</WerewolfGameContext.Provider>;
};
