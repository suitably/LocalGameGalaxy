import { useCallback, useEffect, useState } from 'react';
import { useRouteActive } from '../../../../context/routeActiveContext';
import { sessionStorageSafe, STORAGE_KEYS } from '../../../../lib/storage';
import type { MicrophoneResult, SingerSetup } from '../../hooks/useSingerSetup';
import { isOnScoreBoard } from '../logic/scoreBoardRanking';
import type { PlayerRuntime } from './PlayerRuntime';

const wantsLyricsOnly = () => sessionStorageSafe.get(STORAGE_KEYS.MELODIQ_LYRICS_ONLY) === '1';

interface UseSingerQuestionArgs {
  /** Host only; without it nobody is asked. */
  setup?: SingerSetup;
  players: Pick<PlayerRuntime, 'config'>[];
  /** The song is loaded and could start. */
  isReady: boolean;
  isPlaying: boolean;
  /** The score board is up after the last note: a singer can only join the next song. */
  isFinished: boolean;
}

/**
 * Asks the host who sings when a song would start with nobody to score [ID: HOOK-MELODIQ-SINGER-QUESTION]
 *
 * The start waits for the answer (`holdsStart`). "Just the lyrics" is remembered for the browser
 * session; a microphone stays on by itself. `ask` opens the question again from the stage or the
 * score board (#1285). While Melodiq is kept alive behind another page (#888) nothing opens there,
 * and a song that starts meanwhile plays without asking.
 */
export function useSingerQuestion({
  setup,
  players,
  isReady,
  isPlaying,
  isFinished,
}: UseSingerQuestionArgs) {
  const routeActive = useRouteActive();
  const [isSettled, setIsSettled] = useState(() => wantsLyricsOnly() || !routeActive);
  const [isAskedAgain, setIsAskedAgain] = useState(false);
  /** Switched on at the score board: a singer for the next song, none on stage. */
  const [isNextSongSet, setIsNextSongSet] = useState(false);
  // Started another way (a phone's play command): the question comes too late
  if (isPlaying && !isSettled) setIsSettled(true);

  const hasSinger = players.some((p) => isOnScoreBoard(p.config, 0));
  const holdsStart = !!setup && !hasSinger && !isSettled;
  const isOnScreen = routeActive && !!setup && !setup.isConnecting;
  const isOpen = isOnScreen && ((holdsStart && isReady) || isAskedAgain);

  useEffect(() => {
    if (hasSinger && setup?.awaitsPhone) setup.returnToSong();
  }, [hasSinger, setup]);

  const ask = useCallback(() => setIsAskedAgain(true), []);

  /** Closed without an answer: this song goes on without a singer, the next one asks again. */
  const dismiss = useCallback(() => {
    setIsSettled(true);
    setIsAskedAgain(false);
  }, []);

  const chooseLyrics = () => {
    sessionStorageSafe.set(STORAGE_KEYS.MELODIQ_LYRICS_ONLY, '1');
    dismiss();
  };

  const chooseMicrophone = async (): Promise<MicrophoneResult> => {
    const result = (await setup?.switchOnMicrophone(!isFinished)) ?? 'unavailable';
    if (result === 'on') {
      sessionStorageSafe.remove(STORAGE_KEYS.MELODIQ_LYRICS_ONLY);
      setIsAskedAgain(false);
      setIsNextSongSet(isFinished);
    }
    return result;
  };

  const choosePhones = () => {
    sessionStorageSafe.remove(STORAGE_KEYS.MELODIQ_LYRICS_ONLY);
    setIsAskedAgain(false);
    setup?.connectPhones(!isFinished);
  };

  return {
    holdsStart,
    isOpen,
    isFinished,
    /** Nobody is scored and the host can change that: the stage and the score board offer it. */
    canAsk: !!setup && !hasSinger && !isNextSongSet,
    ask,
    dismiss,
    chooseLyrics,
    chooseMicrophone,
    choosePhones,
  };
}

export type SingerQuestion = ReturnType<typeof useSingerQuestion>;
