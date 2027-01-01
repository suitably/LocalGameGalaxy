/**
 * This device's own Qwixx sheet in a party room [ID: GAME-QWIXX-ROOM-PLAYER]
 *
 * Keeps the sheet locally (`useQwixxState`, one storage key per room and game), shows the room's
 * dice, locks rows other players closed (and opens them again when they take it back), reports the
 * sheet's summary to the room and says "done" for each roll. Mounted with `key={gameId}`, so a new
 * game starts a fresh sheet.
 */
import React, { useEffect, useMemo } from 'react';
import { Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { storage, STORAGE_PREFIXES } from '../../../lib/storage';
import { useQwixxState } from '../useQwixxState';
import {
  closedRows,
  rowsToLock,
  rowsToRelease,
  sameSummary,
  summarizeSheet,
  type QwixxRoomAction,
  type QwixxRoomState,
} from '../logic/qwixxRoom';
import type { RowColor } from '../logic/types';
import { QwixxDiceRoller } from './QwixxDiceRoller';
import { QwixxSheet } from './QwixxSheet';
import { QwixxStickyAction } from './QwixxStickyAction';

interface Props {
  roomId: string;
  myId: string;
  state: QwixxRoomState;
  dispatch: (action: QwixxRoomAction) => void;
  /** This device may roll for the current roller (they allowed help). */
  rollForOther?: boolean;
}

export const QwixxRoomPlayer: React.FC<Props> = ({
  roomId,
  myId,
  state,
  dispatch,
  rollForOther = false,
}) => {
  const { t } = useTranslation();
  const roomPrefix = `${STORAGE_PREFIXES.QWIXX_ROOM_SHEET}${roomId}_`;
  const sheetKey = `${roomPrefix}${state.gameId}`;
  const game = useQwixxState(sheetKey);
  const sheet = game.state.mySheet;

  // Sheets of earlier games in this room are not needed any more.
  useEffect(() => {
    for (const key of storage.findKeysWithPrefix(roomPrefix))
      if (key !== sheetKey) storage.remove(key);
  }, [roomPrefix, sheetKey]);

  // Show the room's dice on this sheet (highlights use them).
  const { roll } = game;
  const diceKey = Object.values(state.dice).join(',');
  useEffect(() => {
    roll(state.dice);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follow the values, not the object
  }, [diceKey, roll]);

  // A row another player closed is closed here too, once this player is done with the roll: lock it
  // (no bonus, no more crosses).
  const { lockRowByRoom, unlockRow } = game;
  const toLock = rowsToLock(sheet, state, myId).join(',');
  useEffect(() => {
    for (const color of toLock.split(',').filter(Boolean)) lockRowByRoom(color as RowColor);
  }, [toLock, lockRowByRoom]);

  // They took it back: the row opens here again, unless this player locked it too.
  const toRelease = rowsToRelease(sheet, state, myId).join(',');
  useEffect(() => {
    for (const color of toRelease.split(',').filter(Boolean)) unlockRow(color as RowColor);
  }, [toRelease, unlockRow]);

  // Tell the room about this sheet whenever its score, misses or locks change.
  const summary = useMemo(() => summarizeSheet(sheet), [sheet]);
  const reported = state.boards[myId];
  useEffect(() => {
    if (!sameSummary(reported, summary)) dispatch({ type: 'REPORT', playerId: myId, summary });
  }, [reported, summary, myId, dispatch]);

  const myRoll = state.players[state.rollerIndex]?.id === myId;
  const canRoll = (myRoll || rollForOther) && !state.rolled && !state.isGameOver;
  const removedDice = useMemo(
    () => [...new Set([...game.removedDice, ...closedRows(state)])],
    [game.removedDice, state],
  );

  return (
    <>
      {!state.ownDice && (
        <QwixxDiceRoller
          dice={state.dice}
          isRolling={game.state.isRolling}
          onRoll={(dice) => canRoll && dispatch({ type: 'ROLL', dice })}
          onDieClick={game.clickDie}
          selectedDie={game.selectedDie}
          disabled={!canRoll}
          maxDieValue={sheet.sheetType === 'longo' ? 8 : 6}
          removedDice={removedDice}
        />
      )}
      <QwixxSheet
        sheet={sheet}
        onCrossNumber={game.crossNumber}
        onLockRow={game.lockRow}
        onUnlockRow={game.unlockRow}
        onAddMiss={game.addMiss}
        onRemoveMiss={game.removeMiss}
        highlightedNumbers={state.ownDice ? null : game.highlightedNumbers}
      />
      {state.rolled && !state.done.includes(myId) && !state.isGameOver && (
        <QwixxStickyAction>
          <Button
            variant="contained"
            size="large"
            onClick={() => dispatch({ type: 'DONE', playerId: myId, rollNo: state.rollNo })}
            data-room-target="qwixx.done"
            sx={{ minWidth: 200, fontWeight: 800 }}
          >
            {t('games.qwixx.room_done')}
          </Button>
        </QwixxStickyAction>
      )}
    </>
  );
};
