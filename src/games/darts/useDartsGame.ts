import { useReducer, useCallback, useEffect } from 'react';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { defaultPlayerNames } from '../../lib/defaultPlayerName';
import { parseDartsState } from './logic/dartsStorage';
import {
  calculatePlayerScore,
  countUpRound,
  createInitialState,
  dartsReducer,
  getDartsResult,
  type DartsState,
} from './logic/dartsReducer';
import type { DartThrow, GameSettings, Player } from './logic/dartsTypes';

export type {
  DartThrow,
  GameSettings,
  Player,
  ThrowMultiplier,
  ThrowValue,
  Turn,
} from './logic/dartsTypes';
export { parseDartsState } from './logic/dartsStorage';
export { calculatePlayerScore, calculateStartingScore, evaluateThrow } from './logic/dartsReducer';

const STORAGE_KEY = STORAGE_KEYS.DARTS_GAME_STATE;

function loadInitialState(): DartsState {
  // Read the saved game from storage once, on the first render
  return createInitialState(
    parseDartsState(storage.getJson<unknown>(STORAGE_KEY, null)),
    defaultPlayerNames(2),
  );
}

export function useDartsGame() {
  const [state, dispatch] = useReducer(dartsReducer, undefined, loadInitialState);
  const { settings, players, turns, currentPlayerIndex, currentTurnThrows, winner } = state;

  // Save state whenever it changes
  useEffect(() => {
    storage.setJson(STORAGE_KEY, {
      settings,
      players,
      turns,
      currentPlayerIndex,
      currentTurnThrows,
      winner,
    });
  }, [settings, players, turns, currentPlayerIndex, currentTurnThrows, winner]);

  const getPlayerScore = useCallback(
    (playerId: string) => {
      const currentPlayerId = players[currentPlayerIndex]?.id ?? null;
      return calculatePlayerScore(
        settings.mode,
        turns,
        currentTurnThrows,
        currentPlayerId,
        playerId,
      );
    },
    [turns, currentTurnThrows, currentPlayerIndex, players, settings.mode],
  );

  const addThrow = useCallback(
    (throwData: DartThrow) => dispatch({ type: 'addThrow', throwData }),
    [],
  );
  const undoThrow = useCallback(() => dispatch({ type: 'undo' }), []);
  const resetGame = useCallback(() => dispatch({ type: 'reset' }), []);
  const updateSettings = useCallback(
    (newSettings: Partial<GameSettings>) =>
      dispatch({ type: 'updateSettings', settings: newSettings }),
    [],
  );
  const updatePlayers = useCallback(
    (newPlayers: Player[]) => dispatch({ type: 'updatePlayers', players: newPlayers }),
    [],
  );

  return {
    settings,
    players,
    turns,
    currentPlayerIndex,
    currentTurnThrows,
    result: getDartsResult(state),
    round: countUpRound(state),
    getPlayerScore,
    addThrow,
    undoThrow,
    resetGame,
    updateSettings,
    updatePlayers,
  };
}
