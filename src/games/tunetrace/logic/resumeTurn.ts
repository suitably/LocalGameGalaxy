/**
 * How a game with timelines goes on after a reload [ID: GAME-TUNETRACE-RESUME-TURN]
 */
import { takeBackVeto } from './chips';
import type { Pick } from './round';
import { canSkip, nextTurn, skipSong, tableAfter, upNext } from './timeline';
import type { Deck, PlacingTurn, TimelineGame, TimelineTurn, VetoingTurn } from './types';

/** The same song before its gap was chosen; the chips on the gaps are back with their players. */
function reopen(turn: VetoingTurn): PlacingTurn {
  const { mode, target, players, chips, round, played, playerId, song } =
    turn.vetoes.reduce<VetoingTurn>((now, { gap }) => takeBackVeto(now, gap), turn);
  return { phase: 'placing', mode, target, players, chips, round, played, playerId, song };
}

/**
 * After the solution the turn counts and the next one begins. Before it, the same player gets
 * another song, because this one may be known by now; only when the playlists have none to spare,
 * it stays.
 */
export function resumeTurn(turn: TimelineTurn, deck: Deck, pick: Pick): TimelineGame {
  if (turn.phase === 'revealed') return nextTurn(turn, deck, pick);
  const open = turn.phase === 'vetoing' ? reopen(turn) : turn;
  return canSkip(open, deck) ? skipSong(open, deck, pick) : open;
}

/** The table and whose turn it is once the game goes on; null when only the result is left. */
export const standing = (turn: TimelineTurn, deck: Deck) =>
  turn.phase === 'revealed'
    ? { table: tableAfter(turn), playerId: upNext(turn, deck) }
    : { table: turn, playerId: turn.playerId };
