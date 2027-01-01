/**
 * Qwixx with everyone on their own device [ID: GAME-QWIXX-ROOM]
 *
 * Each device keeps its own sheet (the single-device reducer); the room shares the dice, whose
 * turn it is to roll, who is done with the current roll, and every player's score summary. After
 * a roll everyone crosses (or not) and taps "done"; once all are done the next player rolls.
 * A row a player closes (crossing its lock number) is closed for everybody: the other sheets lock
 * it too once they are done with the roll (`rowsToLock`), so several players can close the same row
 * with the same white sum (#1673). Two closed rows or four misses end the game when everyone is
 * done with the roll. Both follow the sheets: a
 * miss or a closed row taken back lets the game go on and opens the row again (`rowsToRelease`).
 *
 * With own dice (`ownDice`, #2615) nobody rolls in the app: every turn starts as if its dice lay on
 * the table, so everyone crosses what the real dice show and taps "done".
 */
import { calculateTotalScore, hasLockBonus, INITIAL_DICE } from './qwixxReducer';
import { getSheetRows } from './sheetDefinitions';
import type { DiceValues, PlayerSheet, RowColor } from './types';
import { isHostOrUnclaimed, isHostSender } from '../../../modules/room-game';

export interface QwixxBoardSummary {
  total: number;
  misses: number;
  locked: RowColor[];
}

export interface QwixxRoomState {
  hostId: string;
  players: { id: string; name: string }[];
  /** New with every game (from the host), so each device starts a fresh sheet for it. */
  gameId: string;
  dice: DiceValues;
  rollerIndex: number;
  /** The dice of this turn are on the table (rolled, not everyone done yet). */
  rolled: boolean;
  /** Counts the rolls of the room, never back (missing in states of older apps). */
  rollNo?: number;
  done: string[];
  /** Rows closed before this roll: nobody may cross there any more (missing in older states). */
  closedBefore?: RowColor[];
  boards: Record<string, QwixxBoardSummary>;
  isGameOver: boolean;
  /** Real dice on the table: no roll in the app (missing in states of older apps). */
  ownDice?: boolean;
}

export type QwixxRoomAction =
  | {
      type: 'START';
      hostId: string;
      gameId: string;
      players: { id: string; name: string }[];
      ownDice?: boolean;
    }
  | { type: 'ROLL'; dice: DiceValues }
  /** `rollNo` drops a "done" for an earlier roll (older apps send none). */
  | { type: 'DONE'; playerId: string; rollNo?: number }
  | { type: 'REPORT'; playerId: string; summary: QwixxBoardSummary }
  | { type: 'NEW_GAME'; gameId: string }
  | { type: 'OWN_DICE'; ownDice: boolean }
  /** The host: an away player passes the roll, or their turn to roll. */
  | { type: 'SKIP'; playerId: string };

export const INITIAL_QWIXX_ROOM: QwixxRoomState = {
  hostId: '',
  players: [],
  gameId: '',
  dice: INITIAL_DICE,
  rollerIndex: 0,
  rolled: false,
  done: [],
  boards: {},
  isGameOver: false,
};

const isDie = (n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 8; // Longo rolls d8
const isCount = (n: unknown) => Number.isInteger(n) && (n as number) >= 0;

const COLORS: RowColor[] = ['red', 'yellow', 'green', 'blue'];

/** The player closed this row on their own sheet (not just locked because another player did). */
function closedOnSheet(sheet: PlayerSheet, color: RowColor): boolean {
  const row = sheet[color];
  const rows = getSheetRows(sheet.sheetType || 'classic', sheet.presetIndex, sheet.customRows);
  if (row.lockedByRoom) return false;
  const def = rows.find((r) => r.id === color) ?? rows.find((r) => r.defaultColor === color);
  return !!def && hasLockBonus(def, row, sheet.sheetType);
}

/**
 * What a device tells the room about its sheet. `locked` lists only rows this player closed,
 * not rows locked because someone else closed them.
 */
export function summarizeSheet(sheet: PlayerSheet): QwixxBoardSummary {
  return {
    total: calculateTotalScore(sheet).total,
    misses: sheet.misses,
    locked: COLORS.filter((c) => closedOnSheet(sheet, c)),
  };
}

export const sameSummary = (a: QwixxBoardSummary | undefined, b: QwixxBoardSummary) =>
  !!a && a.total === b.total && a.misses === b.misses && a.locked.join() === b.locked.join();

/** Rows closed on any sheet. */
export function closedRows(state: Pick<QwixxRoomState, 'boards'>): RowColor[] {
  return [...new Set(Object.values(state.boards).flatMap((b) => b.locked))];
}

function closedByOthers(state: QwixxRoomState, myId: string): RowColor[] {
  const others = Object.fromEntries(Object.entries(state.boards).filter(([id]) => id !== myId));
  return closedRows({ boards: others });
}

/**
 * Rows other players closed that are still open on this sheet: lock them (no bonus). A row closed
 * with the roll on the table stays open until this player is done with that roll.
 */
export function rowsToLock(sheet: PlayerSheet, state: QwixxRoomState, myId: string): RowColor[] {
  const crossing = state.rolled && !state.done.includes(myId);
  return closedByOthers(state, myId).filter(
    (c) => !sheet[c].isLocked && (!crossing || !!state.closedBefore?.includes(c)),
  );
}

/** Rows locked here only for the room that nobody else has closed any more: open them again. */
export function rowsToRelease(sheet: PlayerSheet, state: QwixxRoomState, myId: string): RowColor[] {
  const closed = closedByOthers(state, myId);
  return COLORS.filter((c) => sheet[c].isLocked && sheet[c].lockedByRoom && !closed.includes(c));
}

/** Two different rows closed on any sheets, or a sheet with four misses. */
export function gameOver(boards: Record<string, QwixxBoardSummary>): boolean {
  return closedRows({ boards }).length >= 2 || Object.values(boards).some((b) => b.misses >= 4);
}

/** The dice of the next turn are on the table. */
const openRoll = (state: QwixxRoomState): QwixxRoomState => ({
  ...state,
  rolled: true,
  rollNo: (state.rollNo ?? 0) + 1,
  done: [],
  closedBefore: closedRows(state),
});

export function qwixxRoomReducer(state: QwixxRoomState, action: QwixxRoomAction): QwixxRoomState {
  const next = reduce(state, action);
  // Own dice: there is no roll to wait for.
  const waits = next.ownDice && !next.rolled && !next.isGameOver && next.players.length > 0;
  return waits ? openRoll(next) : next;
}

function reduce(state: QwixxRoomState, action: QwixxRoomAction): QwixxRoomState {
  switch (action.type) {
    case 'START':
      return {
        ...INITIAL_QWIXX_ROOM,
        hostId: action.hostId,
        players: action.players.map(({ id, name }) => ({ id, name })),
        gameId: action.gameId,
        ownDice: action.ownDice === true,
      };
    case 'NEW_GAME':
      return {
        ...INITIAL_QWIXX_ROOM,
        hostId: state.hostId,
        players: state.players,
        gameId: action.gameId,
        rollNo: state.rollNo,
        ownDice: state.ownDice,
      };
    case 'OWN_DICE': {
      const ownDice = action.ownDice === true;
      if (ownDice === !!state.ownDice) return state;
      if (ownDice || !state.rolled) return { ...state, ownDice };
      // Back to the app's dice: the same player rolls them, unless the sheets end the game now.
      return { ...state, ownDice, rolled: false, done: [], isGameOver: gameOver(state.boards) };
    }
    case 'ROLL':
      if (state.rolled || state.isGameOver || state.players.length === 0) return state;
      if (!Object.values(action.dice).every(isDie) || Object.keys(action.dice).length !== 6)
        return state;
      return openRoll({ ...state, dice: action.dice });
    case 'SKIP': {
      const { playerId } = action;
      if (state.isGameOver || !state.players.some((p) => p.id === playerId)) return state;
      if (state.rolled) return reduce(state, { type: 'DONE', playerId });
      if (state.players[state.rollerIndex]?.id !== playerId) return state;
      return { ...state, rollerIndex: (state.rollerIndex + 1) % state.players.length };
    }
    case 'DONE': {
      if (action.rollNo !== undefined && action.rollNo !== state.rollNo) return state;
      if (!state.rolled || state.done.includes(action.playerId)) return state;
      const done = [...state.done, action.playerId];
      if (!state.players.every((p) => done.includes(p.id))) return { ...state, done };
      return {
        ...state,
        done: [],
        rolled: false,
        rollerIndex: (state.rollerIndex + 1) % state.players.length,
        isGameOver: gameOver(state.boards),
      };
    }
    case 'REPORT': {
      const { total, misses, locked } = action.summary;
      if (
        !Number.isFinite(total) ||
        !isCount(misses) ||
        !Array.isArray(locked) ||
        !locked.every((c) => COLORS.includes(c))
      )
        return state;
      const boards = { ...state.boards, [action.playerId]: action.summary };
      // The roll is played to the end: the others may still cross it.
      return { ...state, boards, isGameOver: !state.rolled && gameOver(boards) };
    }
    default:
      return state;
  }
}

/** Host-side rule: only the roller rolls, players act for themselves, the host restarts. */
export function qwixxRoomAllows(
  state: QwixxRoomState,
  action: QwixxRoomAction,
  from: string,
): boolean {
  switch (action.type) {
    case 'START':
    case 'NEW_GAME':
    case 'OWN_DICE':
      return isHostOrUnclaimed(state.hostId, from);
    case 'ROLL':
      return state.players[state.rollerIndex]?.id === from;
    case 'SKIP':
      return isHostSender(state.hostId, from);
    default:
      return action.playerId === from && state.players.some((p) => p.id === from);
  }
}
