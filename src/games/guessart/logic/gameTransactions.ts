/**
 * Changes that touch a game and its rounds, each in one transaction [ID: LOGIC-GUESSART-TRANSACTIONS]
 *
 * All of a change is stored or none of it: an interrupted write never leaves a game whose
 * current round is missing or belongs to another state (#1758, #1788).
 */
import { requestToPromise } from '../../../modules/async-game';
import { STORE_GAMES, STORE_ROUNDS, withStores } from './db';
import type { GuessArtGameRecord, GuessArtRound } from './types';

const BOTH = [STORE_GAMES, STORE_ROUNDS];

/** A game has one stored round per number (unique index): a known one keeps its id. */
async function putRound(store: IDBObjectStore, round: GuessArtRound): Promise<void> {
  const key = [round.gameId, round.roundNumber];
  const stored: GuessArtRound | undefined = await requestToPromise(
    store.index('byRoundNumber').get(key),
  );
  await requestToPromise(
    store.put({ ...round, id: stored?.id ?? round.id, updatedAt: new Date().toISOString() }),
  );
}

/**
 * Writes the game and rounds `change` returns for the stored game (`null` when there is none).
 * `change` runs inside the transaction: synchronous, a throw writes nothing.
 */
export const writeGameWithRounds = (
  gameId: string,
  change: (current: GuessArtGameRecord | null) => {
    game: GuessArtGameRecord;
    rounds: GuessArtRound[];
  },
): Promise<GuessArtGameRecord> =>
  withStores(BOTH, 'readwrite', async (tx) => {
    const games = tx.objectStore(STORE_GAMES);
    const current: GuessArtGameRecord | undefined = await requestToPromise(games.get(gameId));
    const { game, rounds } = change(current ?? null);
    if (game !== current) await requestToPromise(games.put(game));
    for (const round of rounds) await putRound(tx.objectStore(STORE_ROUNDS), round);
    return game;
  });

export const deleteGameWithRounds = (gameId: string): Promise<void> =>
  withStores(BOTH, 'readwrite', async (tx) => {
    const rounds = tx.objectStore(STORE_ROUNDS);
    const keys = await requestToPromise(rounds.index('byGame').getAllKeys(gameId));
    for (const key of keys) await requestToPromise(rounds.delete(key));
    await requestToPromise(tx.objectStore(STORE_GAMES).delete(gameId));
  });
