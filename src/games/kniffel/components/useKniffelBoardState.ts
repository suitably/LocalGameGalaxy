import { useState } from 'react';
import type { KniffelCategory, KniffelPlayer } from '../logic/types';
import { canScoreKniffelBonus } from '../logic/kniffelRows';

export interface SelectedCell {
  category: KniffelCategory;
  playerIdx: number;
}

interface Params {
  players: KniffelPlayer[];
  activePlayerIndex: number;
  possibleScores: Record<KniffelCategory, number>;
  rollCount: number;
  disabled: boolean;
  showDice: boolean;
  onScoreCategory: (category: KniffelCategory, score: number) => void;
}

export const useKniffelBoardState = ({
  players,
  activePlayerIndex,
  possibleScores,
  rollCount,
  disabled,
  showDice,
  onScoreCategory,
}: Params) => {
  const [selectedCell, setSelectedCell] = useState<(SelectedCell & { rollCount: number }) | null>(
    null,
  );
  // The question was asked for dice that are gone (party room: a helper rolled, the turn passed on).
  if (
    selectedCell &&
    (selectedCell.playerIdx !== activePlayerIndex || selectedCell.rollCount !== rollCount)
  )
    setSelectedCell(null);

  const handleCellClick = (category: KniffelCategory, playerIdx: number) => {
    if (disabled || playerIdx !== activePlayerIndex) return;
    if (showDice && rollCount === 0) return; // if dice are shown, you must roll first

    // Kniffel bonus is only allowed once a Kniffel is scored and (with dice) another one was rolled
    if (category === 'kniffel_bonus') {
      const kniffel = players[playerIdx].scores.kniffel;
      if (kniffel === null || kniffel === 0) return;
      if (showDice && possibleScores.kniffel_bonus === 0) return;
    } else if (rollCount > 0 && players[playerIdx].scores[category] !== null) {
      return; // a roll never replaces a score
    }
    setSelectedCell({ category, playerIdx, rollCount });
  };

  const handleBonusClick = (playerIdx: number) => {
    const allowed = canScoreKniffelBonus({
      disabled,
      isActivePlayer: playerIdx === activePlayerIndex,
      kniffelScore: players[playerIdx].scores.kniffel,
      showDice,
      rollCount,
      possibleBonus: possibleScores.kniffel_bonus,
    });
    if (!allowed) return;
    if (showDice) onScoreCategory('kniffel_bonus', 50);
    else setSelectedCell({ category: 'kniffel_bonus', playerIdx, rollCount });
  };

  const handleScoreConfirm = (score: number) => {
    if (selectedCell) onScoreCategory(selectedCell.category, score);
    setSelectedCell(null);
  };

  return {
    selectedCell,
    closeModal: () => setSelectedCell(null),
    handleCellClick,
    handleBonusClick,
    handleScoreConfirm,
  };
};
