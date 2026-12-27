import type { CardPlayer } from './types';

export interface OhHellRoundInput {
  bids: Record<string, number>;
  tricks: Record<string, number>;
}

export interface OhHellRoundResult {
  updatedPlayers: CardPlayer[];
  playerDeltas: Record<string, number>;
}

export const processOhHellRound = (
  players: CardPlayer[],
  input: OhHellRoundInput,
  scoringRules: {
    correctBidBonus?: number;
    pointsPerTrick?: number;
    diffPenalty?: number;
  } = {},
): OhHellRoundResult => {
  const bonus = scoringRules.correctBidBonus !== undefined ? scoringRules.correctBidBonus : 20;
  const perTrick = scoringRules.pointsPerTrick !== undefined ? scoringRules.pointsPerTrick : 10;
  const penalty = scoringRules.diffPenalty !== undefined ? scoringRules.diffPenalty : 10;

  const playerDeltas: Record<string, number> = {};

  const updatedPlayers = players.map((player) => {
    const bid = input.bids[player.id] !== undefined ? input.bids[player.id] : 0;
    const tricks = input.tricks[player.id] !== undefined ? input.tricks[player.id] : 0;

    let delta = 0;
    if (tricks === bid) {
      // Correct prediction!
      delta = bonus + tricks * perTrick;
    } else {
      // Wrong prediction
      const diff = Math.abs(tricks - bid);
      delta = -(diff * penalty);
    }

    playerDeltas[player.id] = delta;

    return {
      ...player,
      score: player.score + delta,
      bids: [...player.bids, bid],
      tricksWon: [...player.tricksWon, tricks],
      roundScores: [...player.roundScores, delta],
    };
  });

  return {
    updatedPlayers,
    playerDeltas,
  };
};

/** A round may only be completed while the game is not finished. */
export const canCompleteOhHellRound = (completedRounds: number, totalRounds: number): boolean =>
  completedRounds < totalRounds;

/**
 * Hand size per round: 1 up to the maximum and back down. The maximum is what a 52 card deck
 * deals to everyone with one card left for trumps, at most 10.
 */
export const ohHellRounds = (playerCount: number): number[] => {
  const max = Math.max(1, Math.min(10, Math.floor(51 / Math.max(1, playerCount))));
  const up = Array.from({ length: max }, (_, i) => i + 1);
  return [...up, ...up.slice(0, -1).reverse()];
};

export type OhHellProblem = 'missingBid' | 'range' | 'trickSum' | 'hook';

const isCount = (raw: string, max: number): boolean => /^\d+$/.test(raw) && Number(raw) <= max;

const sumOf = (ids: string[], inputs: Record<string, string>): number =>
  ids.reduce((sum, id) => sum + Number(inputs[id] || 0), 0);

/** Why the bids cannot be locked, or null. An empty bid is a forgotten one, not a 0. */
export const ohHellBidProblem = (
  ids: string[],
  bids: Record<string, string>,
  cardsCount: number,
  hookRule: boolean,
): OhHellProblem | null => {
  if (ids.some((id) => !bids[id])) return 'missingBid';
  if (ids.some((id) => !isCount(bids[id], cardsCount))) return 'range';
  return hookRule && sumOf(ids, bids) === cardsCount ? 'hook' : null;
};

/** Why the round cannot be booked, or null. An empty trick field is 0; the sum checks it. */
export const ohHellTrickProblem = (
  ids: string[],
  tricks: Record<string, string>,
  cardsCount: number,
): OhHellProblem | null => {
  if (ids.some((id) => !isCount(tricks[id] || '0', cardsCount))) return 'range';
  return sumOf(ids, tricks) === cardsCount ? null : 'trickSum';
};

/** Takes the last booked round back and returns what had been entered for it. */
export const reopenLastOhHellRound = (players: CardPlayer[]) => {
  const inputs = (values: (p: CardPlayer) => number[]): Record<string, string> =>
    Object.fromEntries(players.map((p) => [p.id, String(values(p).at(-1) ?? 0)]));
  return {
    players: players.map((p) => ({
      ...p,
      score: p.score - (p.roundScores.at(-1) ?? 0),
      roundScores: p.roundScores.slice(0, -1),
      bids: p.bids.slice(0, -1),
      tricksWon: p.tricksWon.slice(0, -1),
    })),
    bids: inputs((p) => p.bids),
    tricks: inputs((p) => p.tricksWon),
  };
};
