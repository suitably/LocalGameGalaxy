// @vitest-environment happy-dom
/** Game and rounds change together, or not at all (#1758, #1788). Runs on the real IndexedDB code. */
import { beforeEach, expect, it } from 'vitest';
import { TestPhones } from '../../../modules/sync/testing/testPhones';

const SCENE = JSON.stringify({ elements: [{ id: 'e1' }], appState: {}, files: {} });
const load = async () => ({
  ...(await import('./engine')),
  ...(await import('./repository')),
  ...(await import('./gameTransactions')),
});

let phones: TestPhones;
const on = (phone: string) => phones.open(phone, load);
beforeEach(() => {
  phones = new TestPhones();
});

/** Ben has Anna's drawing of "house" and guesses it. */
async function drawnForBen() {
  const anna = await on('anna');
  const { id } = await anna.LocalGameEngine.createGame({ players: ['Anna', 'Ben'] });
  await anna.LocalGameEngine.selectWord(id, { word: 'house', languageCode: 'en' });
  const drawn = await anna.LocalGameEngine.submitDrawing(id, SCENE, 'en');
  await (await on('ben')).LocalGameEngine.importSnapshot(drawn, 'en');
  return id;
}

it('goes on when both phones started the next round', async () => {
  const id = await drawnForBen();
  const ben = await on('ben');
  await ben.LocalGameEngine.submitGuess(id, 'house', 'en');
  const picked = await ben.LocalGameEngine.selectWord(id, { word: 'car', languageCode: 'en' });

  // Anna guessed for Ben with "play here": her round 2 has another id.
  const anna = await on('anna');
  const own = await anna.LocalGameEngine.submitGuess(id, 'house', 'en');
  expect(own.round!.id).not.toBe(picked.round!.id);

  const imported = await anna.LocalGameEngine.importSnapshot(picked, 'en');
  expect(imported).toMatchObject({ updated: true, game: { status: 'drawing' } });
  expect(imported.round).toMatchObject({ id: own.round!.id, status: 'drawing', word: 'car' });
  const drawn = await anna.LocalGameEngine.submitDrawing(id, SCENE, 'en');
  expect(drawn.round).toMatchObject({ roundNumber: 2, status: 'guessing' });
  expect(await anna.fetchRoundsForGame(id)).toHaveLength(2);
});

it('writes neither the game nor a round when one of them fails', async () => {
  const id = await drawnForBen();
  const ben = await on('ben');
  const game = await ben.getLocalGame(id);
  const rounds = await ben.fetchRoundsForGame(id);

  const unstorable = { ...rounds[0], roundNumber: 2, id: 'r2', word: (() => '') as never };
  const write = ben.writeGameWithRounds(id, (current) => ({
    game: { ...current!, roundNumber: 2 },
    rounds: [{ ...rounds[0], status: 'completed' }, unstorable],
  }));
  await expect(write).rejects.toThrow();

  expect(await ben.getLocalGame(id)).toEqual(game);
  expect(await ben.fetchRoundsForGame(id)).toEqual(rounds);
});

it('deletes a game with its rounds and leaves the others', async () => {
  const { LocalGameEngine, fetchRoundsForGame, listLocalGames } = await on('anna');
  const gone = await LocalGameEngine.createGame({ players: ['Anna', 'Ben'] });
  const kept = await LocalGameEngine.createGame({ players: ['Anna', 'Cleo'] });
  await LocalGameEngine.deleteGame(gone.id);
  expect((await listLocalGames()).map((g) => g.id)).toEqual([kept.id]);
  expect(await fetchRoundsForGame(gone.id)).toEqual([]);
  expect(await fetchRoundsForGame(kept.id)).toHaveLength(1);
});
