/**
 * Rounds, entries and corrections of the Oh Hell tracker [ID: GAME-CARDS-OHELL]
 */
import {
  canCompleteOhHellRound,
  ohHellBidProblem,
  ohHellRounds,
  ohHellTrickProblem,
  processOhHellRound,
  reopenLastOhHellRound,
} from '../logic/ohHellEngine';
import { completedRounds, createCardPlayers, toCountMap } from '../logic/cardPlayers';
import { isOhHellProgress, type OhHellProgress, type SavedCardGame } from '../logic/savedCardGame';
import type { CardGameDefinition } from '../logic/types';
import { useTrackerProgress } from './useTrackerProgress';

/** The next round to enter, starting with the bids. */
const freshSheet = (players: OhHellProgress['players']): OhHellProgress => ({
  players,
  phase: 'bidding',
  bids: {},
  tricks: {},
});

export function useOhHellState(
  session: SavedCardGame,
  scoringRules: CardGameDefinition['scoringRules'],
) {
  const { progress, setProgress, restart } = useTrackerProgress<OhHellProgress>(
    session,
    isOhHellProgress,
    () => freshSheet(createCardPlayers(session.players)),
  );
  const { players, phase, bids, tricks } = progress;
  const ids = players.map((p) => p.id);

  const roundsSequence = ohHellRounds(players.length);
  const roundsDone = completedRounds(players);
  const finished = !canCompleteOhHellRound(roundsDone, roundsSequence.length);
  // A finished game stays on its last round.
  const roundIdx = Math.min(roundsDone, roundsSequence.length - 1);
  const cardsThisRound = roundsSequence[roundIdx];

  const hookRule = scoringRules?.allowEqualBidsAndCards === false;
  const problem = finished
    ? null
    : phase === 'bidding'
      ? ohHellBidProblem(ids, bids, cardsThisRound, hookRule)
      : ohHellTrickProblem(ids, tricks, cardsThisRound);

  const handleCompleteRound = () => {
    if (finished || problem) return;
    const result = processOhHellRound(
      players,
      { bids: toCountMap(players, bids), tricks: toCountMap(players, tricks) },
      scoringRules,
    );
    setProgress(freshSheet(result.updatedPlayers));
  };

  // Back one step: from the tricks to the bids, from the bids into the round booked last.
  const handleUndo =
    phase === 'tricks' && !finished
      ? () => setProgress((prev) => ({ ...prev, phase: 'bidding' }))
      : roundsDone > 0
        ? () => setProgress((prev) => ({ phase: 'tricks', ...reopenLastOhHellRound(prev.players) }))
        : undefined;

  return {
    ...progress,
    setProgress,
    restart,
    roundsSequence,
    roundsDone,
    roundIdx,
    finished,
    cardsThisRound,
    problem,
    handleCompleteRound,
    handleUndo,
  };
}
