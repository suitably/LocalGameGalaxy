/**
 * The finished round in a game's snapshot [ID: LOGIC-GUESSART-PREVIOUS-ROUND]
 *
 * A right guess moves the game on to the next round at once, so the other phones never get a
 * state in which the guessed round is the current one. Every snapshot therefore also carries
 * the round before the current one, and the import completes it in the local history (#1388).
 */
import { STORE_ROUNDS, updateItem } from './db';
import { getRoundByNumber } from './repository';
import type { FinishedRound, GameSnapshot, GuessArtGameRecord, GuessArtRound } from './types';

/** The round before the current one as stored here, if it is finished. Without its drawing. */
export async function loadPreviousRound(
  game: Pick<GuessArtGameRecord, 'id' | 'roundNumber'>,
): Promise<FinishedRound | undefined> {
  const number = game.roundNumber - 1;
  if (number < 1) return undefined;
  const round = await getRoundByNumber(game.id, number);
  // Asked for a round this phone never got, the repository answers with another one.
  if (round?.roundNumber !== number || round.status !== 'completed') return undefined;
  const finished: FinishedRound & { canvasData?: string | null } = { ...round };
  delete finished.canvasData;
  return finished;
}

/** Completes the round in the local history. The drawing stays the one this phone has. */
export async function storePreviousRound({ game, previousRound }: GameSnapshot): Promise<void> {
  if (
    previousRound?.status !== 'completed' ||
    previousRound.gameId !== game.id ||
    previousRound.roundNumber !== game.roundNumber - 1
  ) {
    return;
  }
  const { roundNumber } = previousRound;
  const stored = await getRoundByNumber(game.id, roundNumber);
  // A game has one stored round per number: a known one keeps its id.
  const id = stored?.roundNumber === roundNumber ? stored.id : previousRound.id;
  await updateItem<GuessArtRound>(STORE_ROUNDS, id, (current) =>
    current?.status === 'completed'
      ? current
      : { ...previousRound, id, canvasData: current?.canvasData ?? null },
  );
}
