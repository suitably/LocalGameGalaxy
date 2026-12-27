/**
 * Gartic Phone in a party room: pure reducer for `useRoomReducer` [ID: GARTIC-ROOM-REDUCER]
 *
 * The party host applies every action; guests only send them (#647 S6). `authorize` keeps a
 * player from submitting or joining for somebody else and reserves host actions for the host.
 */
import {
  addPlayerToGarticGame,
  createInitialGarticState,
  getPlayerTaskForRound,
  startGarticGame,
  submitPlayerGarticStep,
  isPlayingGartic,
} from '../garticEngine';
import type { GarticGameState, GarticPlayer } from '../types';
import { isHostSender } from '../../../modules/room-game';

export type GarticRoomAction =
  | { type: 'join'; player: GarticPlayer }
  /** `roundIndex` drops a submit that arrives after its round (older apps send none). */
  | { type: 'stepSubmit'; playerId: string; content: string; roundIndex?: number }
  | { type: 'reveal'; bookIndex: number; stepIndex: number }
  /** `playerIds`: who is still in the room and gets a book (older apps send none: everyone). */
  | { type: 'restart'; playerIds?: string[] }
  | { type: 'forceEnd' }
  /** The host: hands in an empty step for an away player, so the round can end. */
  | { type: 'skip'; playerId: string };

/** What a skipped step holds: a dash, or a drawing without a stroke. */
const SKIPPED_TEXT = '—';
const SKIPPED_DRAWING = JSON.stringify({ elements: [] });

/** Guest placeholder until the host's first state arrives. */
export function emptyGarticState(roomId: string): GarticGameState {
  return { ...createInitialGarticState('', '', roomId), players: [], books: [], totalRounds: 0 };
}

export function garticRoomReducer(
  state: GarticGameState,
  action: GarticRoomAction,
): GarticGameState {
  switch (action.type) {
    case 'join':
      return addPlayerToGarticGame(state, action.player);
    case 'stepSubmit':
      if (action.roundIndex !== undefined && action.roundIndex !== state.roundIndex) return state;
      return submitPlayerGarticStep(state, action.playerId, action.content);
    case 'reveal':
      return state.currentRevealBookIndex === action.bookIndex &&
        state.currentRevealStepIndex === action.stepIndex
        ? state
        : {
            ...state,
            currentRevealBookIndex: action.bookIndex,
            currentRevealStepIndex: action.stepIndex,
          };
    case 'restart': {
      const present = state.players.filter((p) => action.playerIds?.includes(p.id) ?? true);
      const players = present.length > 0 ? present : state.players;
      return startGarticGame({ ...state, players, phase: 'prompt', roundIndex: 0, books: [] });
    }
    case 'forceEnd':
      return state.phase === 'lobby' ? state : { ...state, phase: 'lobby' };
    case 'skip': {
      // A late joiner waits for the next game: nothing is owed.
      if (!isPlayingGartic(state, action.playerId)) return state;
      const { taskType } = getPlayerTaskForRound(state, action.playerId);
      const content = taskType === 'drawing' ? SKIPPED_DRAWING : SKIPPED_TEXT;
      return submitPlayerGarticStep(state, action.playerId, content);
    }
  }
}

export function garticRoomAllows(
  state: GarticGameState,
  action: GarticRoomAction,
  from: string,
): boolean {
  switch (action.type) {
    case 'join':
      return action.player.id === from || isHostSender(state.hostId, from);
    case 'stepSubmit':
      return action.playerId === from;
    default:
      return isHostSender(state.hostId, from);
  }
}
