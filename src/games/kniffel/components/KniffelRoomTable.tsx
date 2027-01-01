/**
 * Dice and score sheet of a Kniffel party room [ID: GAME-KNIFFEL-ROOM-TABLE]
 *
 * Each move names the table it was made on (`tableNo`), so the host drops one for dice the player
 * has not seen; while a move is on its way the table is locked (`useKniffelSentMoves`).
 * With own dice there is only the sheet: a tap on a box asks for the score.
 */
import React from 'react';
import { isBonusTaken } from '../logic/kniffelReducer';
import type { KniffelRoomAction, KniffelRoomState } from '../logic/kniffelRoom';
import { evaluatePossibleScores } from '../logic/kniffelScoring';
import { KniffelBoard } from './KniffelBoard';
import { KniffelDiceRoller } from './KniffelDiceRoller';
import { useKniffelSentMoves } from './useKniffelSentMoves';

interface Props {
  state: KniffelRoomState;
  dispatch: (action: KniffelRoomAction) => void;
  /** This device may play the current turn. */
  canAct: boolean;
}

const noop = () => {};

export const KniffelRoomTable: React.FC<Props> = ({ state, dispatch, canAct }) => {
  const rules = state.rules ?? 'kniffel';
  const scores = state.players[state.activePlayerIndex]?.scores;
  const { tableNo, ownDice = false } = state;
  const moves = useKniffelSentMoves(state);
  return (
    <>
      {!ownDice && (
        <KniffelDiceRoller
          dice={state.dice}
          heldDice={state.heldDice}
          rollCount={state.rollCount}
          onRollStart={() => moves.noteTurnMove('ROLL')}
          onRoll={(dice) => dispatch({ type: 'ROLL', dice, tableNo })}
          onToggleHold={(index) => {
            moves.noteHold(index);
            dispatch({ type: 'HOLD', index, tableNo });
          }}
          disabled={!canAct || isBonusTaken(state) || moves.leaving}
          rollLocked={moves.waiting}
          lockedDice={moves.holding}
          rolling={moves.rolling}
        />
      )}
      <KniffelBoard
        players={state.players}
        activePlayerIndex={state.activePlayerIndex}
        possibleScores={evaluatePossibleScores(state.dice, rules, scores)}
        rules={rules}
        rollCount={state.rollCount}
        onScoreCategory={(category, score) => {
          moves.noteTurnMove('SCORE');
          dispatch({ type: 'SCORE', category, score, tableNo });
        }}
        onSwitchPlayer={noop}
        disabled={!canAct || moves.leaving}
        gameOver={state.isGameOver}
        showDice={!ownDice}
      />
    </>
  );
};
