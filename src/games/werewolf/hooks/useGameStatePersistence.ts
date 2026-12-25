import { useCallback } from 'react';
import type { GamePhase, GameState } from '../logic/types';
import { isRunningWerewolfGame, isSavedGameData, type SavedGameData } from '../logic/persistedGame';
import { storage, STORAGE_KEYS } from '../../../lib/storage';

const STORAGE_KEY = STORAGE_KEYS.WEREWOLF_STATE;

export interface SavedGameInfo {
  round: number;
  phase?: GamePhase;
  playerCount: number;
  savedAt: string;
}

/**
 * `useGameStatePersistence` — Werewolf Session Persistence Hook
 *
 * Provides crash-recovery and session-resume functionality by serializing
 * the active `GameState` to centralized `storage` under `STORAGE_KEYS.WEREWOLF_STATE`.
 *
 * State is **only saved while a game runs**: neither the setup (pre-game configuration)
 * nor a finished game is kept, so there is nothing to continue afterwards.
 */
export const useGameStatePersistence = () => {
  const saveGameState = useCallback((state: GameState) => {
    if (state.phase !== 'SETUP' && state.phase !== 'GAME_OVER') {
      const dataToSave: SavedGameData = {
        state,
        savedAt: new Date().toISOString(),
      };
      storage.setJson(STORAGE_KEY, dataToSave);
    } else {
      storage.remove(STORAGE_KEY);
    }
  }, []);

  const loadGameState = useCallback((): GameState | null => {
    const parsed = storage.getValidated(STORAGE_KEY, isSavedGameData, null);
    if (parsed && parsed.state) {
      return parsed.state;
    }
    return null;
  }, []);

  const getSavedGameInfo = useCallback((): SavedGameInfo | null => {
    const parsed = storage.getValidated(STORAGE_KEY, isSavedGameData, null);
    if (parsed && parsed.state) {
      return {
        round: parsed.state.round,
        phase: parsed.state.phase,
        playerCount: parsed.state.players.length,
        savedAt: parsed.savedAt,
      };
    }
    return null;
  }, []);

  const clearSavedGame = useCallback(() => {
    storage.remove(STORAGE_KEY);
  }, []);

  const hasSavedGame = useCallback((): boolean => {
    return isRunningWerewolfGame(storage.getValidated(STORAGE_KEY, isSavedGameData, null));
  }, []);

  return {
    saveGameState,
    loadGameState,
    getSavedGameInfo,
    clearSavedGame,
    hasSavedGame,
  };
};
