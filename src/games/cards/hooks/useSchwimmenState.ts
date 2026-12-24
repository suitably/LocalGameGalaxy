import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createCardPlayers } from '../logic/cardPlayers';
import {
  isSchwimmenProgress,
  type SavedCardGame,
  type SchwimmenHistoryEntry,
  type SchwimmenProgress,
} from '../logic/savedCardGame';
import {
  adjustPlayerLives,
  processSchwimmenRound,
  schwimmenOutcome,
} from '../logic/schwimmenEngine';
import type { CardPlayer } from '../logic/types';
import { useTrackerProgress } from './useTrackerProgress';

const names = (players: CardPlayer[]): string => players.map((p) => p.name).join(', ');

/** State and handlers of a Schwimmen (31) life tracker; the rules live in `schwimmenEngine`. */
export const useSchwimmenState = (session: SavedCardGame, defaultLives: number) => {
  const { t } = useTranslation();

  const {
    progress,
    setProgress,
    restart: restartProgress,
  } = useTrackerProgress<SchwimmenProgress>(session, isSchwimmenProgress, () => ({
    players: createCardPlayers(session.players, defaultLives),
    selectedLoserIds: [],
    roundHistory: [],
    outcome: null,
  }));
  const [blitzConfirmPlayer, setBlitzConfirmPlayer] = useState<CardPlayer | null>(null);

  const { players, selectedLoserIds, roundHistory, outcome } = progress;
  const roundNumber = roundHistory.length + 1;
  const activePlayers = players.filter((p) => !p.isEliminated);

  const applyRound = (
    result: ReturnType<typeof processSchwimmenRound>,
    entry: Omit<SchwimmenHistoryEntry, 'round' | 'snapshot'>,
  ) => {
    setProgress({
      players: result.updatedPlayers,
      selectedLoserIds: [],
      roundHistory: [{ ...entry, round: roundNumber, snapshot: players }, ...roundHistory],
      outcome: schwimmenOutcome(result),
    });
  };

  const toggleLoser = (playerId: string) => {
    setProgress((prev) => ({
      ...prev,
      selectedLoserIds: prev.selectedLoserIds.includes(playerId)
        ? prev.selectedLoserIds.filter((id) => id !== playerId)
        : [...prev.selectedLoserIds, playerId],
    }));
  };

  const evaluateRound = () => {
    if (selectedLoserIds.length === 0) return;
    const result = processSchwimmenRound(players, { losers: selectedLoserIds });
    const loserNames = names(players.filter((p) => selectedLoserIds.includes(p.id)));
    applyRound(result, {
      description: `${loserNames} ${t('games.cards.schwimmen.lost_life_desc')}`,
      losers: selectedLoserIds,
      isBlitz: false,
    });
  };

  const executeBlitz = (player: CardPlayer) => {
    const result = processSchwimmenRound(players, { blitzWinnerId: player.id });
    const penalized = names(players.filter((p) => !p.isEliminated && p.id !== player.id));
    applyRound(result, {
      description: t('games.cards.schwimmen.blitz_history', {
        name: player.name,
        others: penalized,
      }),
      losers: result.losers,
      isBlitz: true,
      blitzWinnerName: player.name,
    });
    setBlitzConfirmPlayer(null);
  };

  const undo = () => {
    if (roundHistory.length === 0) return;
    setProgress({
      players: roundHistory[0].snapshot,
      selectedLoserIds: [],
      roundHistory: roundHistory.slice(1),
      outcome: null,
    });
  };

  const adjustLife = (playerId: string, delta: number) => {
    setProgress((prev) => ({
      ...prev,
      players: adjustPlayerLives(prev.players, playerId, delta, defaultLives),
    }));
  };

  const restart = () => {
    restartProgress();
    setBlitzConfirmPlayer(null);
  };

  return {
    players,
    activePlayers,
    roundNumber,
    selectedLoserIds,
    roundHistory,
    outcome,
    blitzConfirmPlayer,
    setBlitzConfirmPlayer,
    toggleLoser,
    evaluateRound,
    executeBlitz,
    undo,
    adjustLife,
    restart,
  };
};
