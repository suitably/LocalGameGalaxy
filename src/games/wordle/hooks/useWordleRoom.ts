/**
 * Word Guess in a party room: sealed race plus the host's chores [ID: HOOK-WORDLE-ROOM]
 *
 * The host keeps the roster in step before the first round and draws each round's word in its own
 * language. Room rounds never touch the daily streak or the solo statistics.
 */
import { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useSealedPartyGame } from '../../../modules/party';
import type { SealedGame } from '../../../modules/room-game/sealed';
import { loadFullDictionary } from '../logic/fullDictionary';
import { wordleEngine } from '../logic/wordleEngine';
import {
  INITIAL_RACE_STATE,
  wordleRaceAllows,
  wordleRaceReducer,
  wordleRaceView,
  type RaceAction,
  type RaceState,
  type RaceView,
} from '../logic/wordleRace';

const GAME: SealedGame<RaceState, RaceAction, RaceView> = {
  // Only the host runs the reducer, so solve times come from one clock.
  reducer: (state, action) => wordleRaceReducer(state, action, Date.now()),
  allows: wordleRaceAllows,
  playerIds: (state) => state.players.map((p) => p.id),
  viewFor: wordleRaceView,
};

export function useWordleRoom(roomId: string) {
  const { i18n } = useTranslation();
  const { room, view, dispatch, synced, retry } = useSealedPartyGame({
    gameKey: 'wordle',
    roomId,
    game: GAME,
    initialState: INITIAL_RACE_STATE,
  });
  const { isHost, myId, players } = room;

  useEffect(() => {
    if (isHost && players.length > 0) dispatch({ type: 'SETUP', hostId: myId, players });
  }, [isHost, myId, players, dispatch]);

  // The host checks guesses against it, also one without a seat or one that took over.
  const roundLang = view && view.phase !== 'lobby' ? view.lang : null;
  useEffect(() => {
    // Offline or a missing chunk: the sender's check stands alone.
    if (roundLang) void loadFullDictionary(roundLang).catch(() => {});
  }, [roundLang]);

  const start = useCallback(() => {
    const lang = i18n.language.startsWith('de') ? 'de' : 'en';
    dispatch({
      type: 'START',
      hostId: myId,
      players,
      lang,
      target: wordleEngine.getRandomTargetWord(lang),
    });
  }, [i18n.language, myId, players, dispatch]);

  return { room, view, dispatch, synced, retry, start };
}
