/**
 * Header title of a running GuessArt round [ID: HOOK-GUESSART-HEADER-TITLE]
 *
 * The secret word for the drawer, round and players for everyone else; used on one device, over
 * days and in a party room.
 */
import { useEffect, useMemo } from 'react';
import { useHeaderLayout } from '../../../context/headerLayoutContextCore';
import { defaultPlayerName } from '../../../lib/defaultPlayerName';
import { GuessArtHeaderTitle } from '../components/GuessArtHeaderTitle';
import { getTurnPlayers } from '../logic/turnUtils';
import type { GuessArtGameRecord, GuessArtRound } from '../logic/types';

export function useGuessArtHeaderTitle(
  game: GuessArtGameRecord | null,
  round: GuessArtRound | null,
  /** The player whose turn it is plays on this device: only then the word is shown. */
  isCurrentTurnLocal: boolean,
  gameName?: string | null,
) {
  const { setCustomHeaderTitle } = useHeaderLayout();
  const { drawer, guesser } = getTurnPlayers(game, round);
  const currentDrawer = drawer?.name || round?.drawnByName || defaultPlayerName(1);
  const currentGuesser = guesser?.name || round?.guesserName || defaultPlayerName(2);
  const isDrawing = round?.status === 'drawing' || round?.status === 'selecting';

  const title = useMemo(
    () =>
      game && round ? (
        <GuessArtHeaderTitle
          round={round}
          isDrawing={isDrawing}
          isCurrentTurnLocal={isCurrentTurnLocal}
          currentDrawer={currentDrawer}
          currentGuesser={currentGuesser}
          effectiveGameName={gameName}
        />
      ) : null,
    [game, round, isDrawing, isCurrentTurnLocal, currentDrawer, currentGuesser, gameName],
  );

  useEffect(() => {
    setCustomHeaderTitle(title);
  }, [title, setCustomHeaderTitle]);
  useEffect(() => () => setCustomHeaderTitle(null), [setCustomHeaderTitle]);

  return { currentTurnName: isDrawing ? currentDrawer : currentGuesser };
}
