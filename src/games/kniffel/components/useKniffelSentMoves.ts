/**
 * The moves of this device the room has not answered yet [ID: GAME-KNIFFEL-SENT-MOVES]
 *
 * A guest shows the old dice until the host's next state arrives. Until then the table is locked, so
 * a second tap is not a second move. A move counts as answered once the shown state has changed the
 * way it should; a lost one is given up after a few seconds. On the host the answer comes at once.
 */
import { useEffect, useState } from 'react';
import { isBonusTaken } from '../logic/kniffelReducer';
import { filledBoxes, type KniffelRoomState } from '../logic/kniffelRoom';

const GIVE_UP_MS = 4000;

type SentMove =
  | { type: 'ROLL' | 'SCORE'; table: string }
  | { type: 'HOLD'; table: string; index: number; held: boolean };

/** Changes with every throw, score and turn; not only `tableNo`, which hosts with an older app do not send. */
const tableKey = (s: KniffelRoomState) =>
  [s.tableNo, s.activePlayerIndex, s.rollCount, filledBoxes(s.players), isBonusTaken(s)].join();

const isOpen = (move: SentMove, state: KniffelRoomState) =>
  move.table === tableKey(state) &&
  (move.type !== 'HOLD' || state.heldDice[move.index] !== move.held);

export function useKniffelSentMoves(state: KniffelRoomState) {
  const [sent, setSent] = useState<SentMove[]>([]);

  useEffect(() => {
    if (sent.length === 0) return;
    const timer = setTimeout(() => setSent([]), GIVE_UP_MS);
    return () => clearTimeout(timer);
  }, [sent]);

  const open = sent.filter((move) => isOpen(move, state));
  const table = tableKey(state);
  return {
    /** Any move is on its way. */
    waiting: open.length > 0,
    /** A roll is on its way (or its animation runs). */
    rolling: open.some((move) => move.type === 'ROLL'),
    /** A roll or score is on its way: the dice on the table are about to change. */
    leaving: open.some((move) => move.type !== 'HOLD'),
    /** Dice whose hold is on its way. */
    holding: open.flatMap((move) => (move.type === 'HOLD' ? [move.index] : [])),
    noteTurnMove: (type: 'ROLL' | 'SCORE') => setSent([...open, { type, table }]),
    noteHold: (index: number) =>
      setSent([...open, { type: 'HOLD', table, index, held: !state.heldDice[index] }]),
  };
}
