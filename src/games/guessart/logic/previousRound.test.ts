// @vitest-environment happy-dom
/** Both phones of a game over days show the same finished round (#1388). */
import { beforeEach, expect, it } from 'vitest';
import { TestPhones } from '../../../modules/sync/testing/testPhones';
import type { GameSnapshot } from './types';

const SCENE = JSON.stringify({ elements: [{ id: 'e1' }], appState: {}, files: {} });
const FINISHED = { roundNumber: 1, status: 'completed', word: 'house', guesses: ['tree', 'house'] };

const loadEngine = async () => (await import('./engine')).LocalGameEngine;
let phones: TestPhones;
let gameId: string;
let drawn: GameSnapshot;

const on = (phone: string) => phones.open(phone, loadEngine);

async function historyOn(phone: string) {
  const rounds = await (await on(phone)).listRounds(gameId, 'en');
  return rounds.sort((a, b) => a.roundNumber - b.roundNumber);
}

/** Anna drew "house"; Ben has the drawing. */
beforeEach(async () => {
  phones = new TestPhones();
  const anna = await on('anna');
  gameId = (await anna.createGame({ players: ['Anna', 'Ben'], language: 'en' })).id;
  await anna.selectWord(gameId, { word: 'house', languageCode: 'en' });
  drawn = await anna.submitDrawing(gameId, SCENE, 'en');
  await (await on('ben')).importSnapshot(drawn, 'en');
});

/** Ben guesses "tree" (wrong), then "house"; only the last state reaches the others. */
async function benGuesses(): Promise<GameSnapshot> {
  const ben = await on('ben');
  await ben.submitGuess(gameId, 'tree', 'en');
  return ben.submitGuess(gameId, 'house', 'en');
}

it("completes the round in the drawer's history and keeps the drawing", async () => {
  const guessed = await benGuesses();
  await (await on('anna')).importSnapshot(guessed, 'en');

  const [first, second] = await historyOn('anna');
  expect(first).toMatchObject({ ...FINISHED, guess: 'house', canvasData: SCENE });
  expect(first.completedAt).toBeTruthy();
  expect(second).toMatchObject({ roundNumber: 2, status: 'selecting' });
  const [onBen] = await historyOn('ben');
  expect({ ...first, updatedAt: '' }).toEqual({ ...onBen, updatedAt: '' });
});

it('completes it also when the drawer only sees the next drawing', async () => {
  await benGuesses();
  const ben = await on('ben');
  await ben.selectWord(gameId, { word: 'car', languageCode: 'en' }, 'en');
  const nextDrawing = await ben.submitDrawing(gameId, SCENE, 'en');
  await (await on('anna')).importSnapshot(nextDrawing, 'en');

  const [first, second] = await historyOn('anna');
  expect(first).toMatchObject({ ...FINISHED, canvasData: SCENE });
  expect(second).toMatchObject({ roundNumber: 2, status: 'guessing', word: 'car' });
});

it('sends the finished round with every state of the next one, without its drawing', async () => {
  const guessed = await benGuesses();
  const ben = await on('ben');
  const states = [
    guessed,
    await ben.getGameSnapshot(gameId),
    await ben.updateGameDetails(gameId, { name: 'Friday' }),
    await ben.selectWord(gameId, { word: 'car', languageCode: 'en' }),
    await ben.submitDrawing(gameId, SCENE),
    await ben.requestHint(gameId),
    await ben.submitGuess(gameId, 'bus'),
  ];
  for (const { previousRound } of states) {
    expect(previousRound).toMatchObject(FINISHED);
    expect(previousRound).not.toHaveProperty('canvasData');
  }
  expect(drawn.previousRound).toBeUndefined();
});

it('shows the round, without a drawing, on a phone that missed it completely', async () => {
  const guessed = await benGuesses();
  await (await on('cleo')).importSnapshot(guessed, 'en');

  const [first, second] = await historyOn('cleo');
  expect(first).toMatchObject({ ...FINISHED, canvasData: null });
  expect(second).toMatchObject({ roundNumber: 2, status: 'selecting' });
});

it('repairs the history from a state that is otherwise already known', async () => {
  const guessed = await benGuesses();
  const fromOldVersion: GameSnapshot = { game: guessed.game, round: guessed.round };
  const anna = await on('anna');
  await anna.importSnapshot(fromOldVersion, 'en');
  expect((await historyOn('anna'))[0]).toMatchObject({ status: 'guessing', guesses: [] });

  const result = await (await on('anna')).importSnapshot(guessed, 'en');
  expect(result.updated).toBe(false); // no second notification
  expect((await historyOn('anna'))[0]).toMatchObject(FINISHED);
});

it('ignores a previous round that is unfinished, of another game or not the one before', async () => {
  const guessed = await benGuesses();
  const finished = guessed.previousRound!;
  const wrong = [
    { ...finished, status: 'guessing' as const },
    { ...finished, gameId: 'another-game' },
    { ...finished, roundNumber: 2 },
  ];
  const anna = await on('anna');
  for (const previousRound of wrong) {
    await anna.importSnapshot({ ...guessed, previousRound }, 'en');
  }
  const rounds = await historyOn('anna');
  expect(rounds.map((r) => [r.roundNumber, r.status])).toEqual([
    [1, 'guessing'],
    [2, 'selecting'],
  ]);
});

it('never changes a round that is already finished here', async () => {
  const guessed = await benGuesses();
  const other = { ...guessed.previousRound!, guesses: ['something else'] };
  await (await on('ben')).importSnapshot({ ...guessed, previousRound: other }, 'en');
  expect((await historyOn('ben'))[0]).toMatchObject({ ...FINISHED, canvasData: SCENE });
});
