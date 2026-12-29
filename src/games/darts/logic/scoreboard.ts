/**
 * What the scoreboards show besides the scores [ID: GAME-DARTS-SCOREBOARD]
 */
import type { DartsResult, Player, Turn } from './dartsTypes';

/**
 * Who the big card shows: the winner, everyone tied for a draw, else the player in turn (never
 * empty). `others` are the rest in playing order.
 */
export function splitPlayers(
  players: Player[],
  currentPlayerIndex: number,
  result: DartsResult,
): { focus: Player[]; others: Player[] } {
  const ids =
    result.status === 'won' ? [result.winnerId] : result.status === 'draw' ? result.playerIds : [];
  const leaders = players.filter((p) => ids.includes(p.id));
  const focus = leaders.length > 0 ? leaders : [players[currentPlayerIndex] ?? players[0]];
  return { focus, others: players.filter((p) => !focus.includes(p)) };
}

/** The player's last finished turn, null before the first one. */
export function lastTurnOf(
  turns: Turn[],
  playerId: string,
): { busted: boolean; points: number } | null {
  const turn = turns.filter((t) => t.playerId === playerId).at(-1);
  if (!turn) return null;
  return { busted: turn.busted, points: Math.abs(turn.scoreBefore - turn.scoreAfter) };
}
