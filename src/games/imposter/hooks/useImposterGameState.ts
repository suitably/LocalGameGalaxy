import { useEffect, useState } from 'react';
import type { Player, GameState, DbCategory } from '../logic/types';
import { pickWordPair } from '../logic/pickWordPair';
import { clampImposterCount } from '../logic/imposterRoom';
import { isRunningRound, isSavedImposterRound } from '../logic/savedRound';
import type { CountdownClock } from '../../../hooks/usePausableCountdown';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { shuffle } from '../../../lib/utils/shuffle';
import { localId } from '../../../lib/secureRandom';

const INITIAL_STATE: GameState = {
  phase: 'LOBBY',
  players: [],
  selectedCategories: [],
  selectedWord: null,
  selectedHint: null,
  imposterCount: 1,
  timerLength: 300,
  remainingTime: 300,
  isPaused: false,
  currentPlayerIndex: 0,
  winner: null,
};

const loadRound = () =>
  storage.getValidated(STORAGE_KEYS.IMPOSTER_ROUND, isSavedImposterRound, null);

/**
 * The round on this device. It is saved after every change; a round found in storage waits behind
 * `isWaiting` until somebody continues it, so nobody sees an open card after a reload (#1374).
 */
export function useImposterGameState(lobbyPlayers: Array<{ name: string }>, language: string) {
  const [gameState, setGameState] = useState<GameState>(() => loadRound() ?? INITIAL_STATE);
  const [isWaiting, setIsWaiting] = useState(() => isRunningRound(gameState));

  useEffect(() => {
    if (isRunningRound(gameState)) storage.setJson(STORAGE_KEYS.IMPOSTER_ROUND, gameState);
    else storage.remove(STORAGE_KEYS.IMPOSTER_ROUND);
  }, [gameState]);

  const startRound = async (
    setup: { categories: DbCategory[]; imposterCount: number; timerLength: number },
    roster: Array<{ name: string }>,
  ) => {
    const drawn = await pickWordPair(setup.categories, language);
    if (!drawn) return;
    const { word, hint } = drawn;

    const playerList: Player[] = roster.map((p, idx) => ({
      id: localId(`p_${idx}`, 5),
      name: p.name,
      isImposter: false,
      isKicked: false,
    }));

    const imposterCount = clampImposterCount(setup.imposterCount, playerList.length);
    const shuffled = shuffle(playerList);
    const imposterIds = new Set(shuffled.slice(0, imposterCount).map((p) => p.id));

    const updatedPlayers = playerList.map((p) => ({
      ...p,
      isImposter: imposterIds.has(p.id),
      isKicked: false,
    }));

    setGameState({
      ...gameState,
      phase: 'HANDOVER',
      players: updatedPlayers,
      selectedCategories: setup.categories,
      selectedWord: word,
      selectedHint: hint,
      imposterCount,
      timerLength: setup.timerLength,
      remainingTime: setup.timerLength,
      isPaused: false,
      currentPlayerIndex: 0,
      winner: null,
    });
  };

  const startGame = (setup: Parameters<typeof startRound>[0]) => startRound(setup, lobbyPlayers);

  /** The same people and settings again, whatever the shared player list says by now. */
  const nextRound = () =>
    startRound(
      {
        categories: gameState.selectedCategories,
        imposterCount: gameState.imposterCount,
        timerLength: gameState.timerLength,
      },
      gameState.players,
    );

  const nextHandover = () => {
    if (gameState.currentPlayerIndex < gameState.players.length - 1) {
      setGameState((prev) => ({ ...prev, currentPlayerIndex: prev.currentPlayerIndex + 1 }));
    } else {
      setGameState((prev) => ({ ...prev, phase: 'TIMER' }));
    }
  };

  const goToVoting = () => setGameState((prev) => ({ ...prev, phase: 'VOTING' }));

  const handleKick = (playerId: string) => {
    const kickedPlayer = gameState.players.find((p) => p.id === playerId);
    const winners = kickedPlayer?.isImposter ? 'NORMAL' : 'IMPOSTERS';

    setGameState((prev) => ({
      ...prev,
      phase: 'RESULT',
      players: prev.players.map((p) => (p.id === playerId ? { ...p, isKicked: true } : p)),
      winner: winners as 'IMPOSTERS' | 'NORMAL',
    }));
  };

  const saveClock = ({ left, paused }: CountdownClock) =>
    setGameState((prev) =>
      prev.phase === 'TIMER' ? { ...prev, remainingTime: left, isPaused: paused } : prev,
    );

  const continueRound = () => setIsWaiting(false);

  const resetGame = () => {
    setGameState(INITIAL_STATE);
    setIsWaiting(false);
  };

  return {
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
  };
}
