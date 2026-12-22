/** The race as a sealed room game [ID: GAME-WORDLE-RACE-SEALED] */
import type { SealedGame } from '../../../modules/room-game/sealed';
import type { SealedKeep } from '../../../modules/party';
import {
  isRaceState,
  raceForKeeping,
  wordleRaceAllows,
  wordleRaceReducer,
  wordleRaceView,
  type RaceAction,
  type RaceState,
  type RaceView,
} from './wordleRace';

export const RACE_GAME: SealedGame<RaceState, RaceAction, RaceView> = {
  // Only the host runs the reducer, so solve times come from one clock.
  reducer: (state, action) => wordleRaceReducer(state, action, Date.now()),
  allows: wordleRaceAllows,
  playerIds: (state) => state.players.map((p) => p.id),
  viewFor: wordleRaceView,
};

/** A reload of the host page keeps the round and the win counts. */
export const RACE_KEEP: SealedKeep<RaceState> = {
  isState: isRaceState,
  forKeeping: raceForKeeping,
};
