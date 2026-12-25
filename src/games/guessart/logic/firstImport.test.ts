/** #1490: two states of a game this device does not have yet arrive together. */
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LocalGameEngine } from './engine';
import type { GameSnapshot } from './types';

const useDevice = (indexedDB: IDBFactory) => vi.stubGlobal('window', { indexedDB });
beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  useDevice(new IDBFactory());
});
afterEach(() => vi.unstubAllGlobals());

/** A drawn game after the first guess, after the second one and after the right one. */
async function played(): Promise<Record<'first' | 'second' | 'solved', GameSnapshot>> {
  const { id } = await LocalGameEngine.createGame({ players: ['Ann', 'Bob'], language: 'en' });
  await LocalGameEngine.selectWord(id, { word: 'Dog', languageCode: 'en' });
  await LocalGameEngine.submitDrawing(id, JSON.stringify({ elements: [{ id: 'e1' }] }));
  const first = await LocalGameEngine.submitGuess(id, 'cat');
  const second = await LocalGameEngine.submitGuess(id, 'cow');
  const solved = await LocalGameEngine.submitGuess(id, 'dog');
  return structuredClone({ first, second, solved });
}

type State = 'first' | 'second' | 'solved';
it.each<[State, State, number, number]>([
  ['solved', 'second', 2, 0],
  ['second', 'solved', 2, 0],
  ['second', 'first', 1, 2],
  ['first', 'second', 1, 2],
])('keeps the newer of "%s" and "%s"', async (one, other, roundNumber, guesses) => {
  const states = await played();
  const { LocalGameEngine: joiner } = await import('./engine'); // another device
  useDevice(new IDBFactory());
  await Promise.all([joiner.importSnapshot(states[one]), joiner.importSnapshot(states[other])]);
  const { game, round } = await joiner.getGameSnapshot(states.first.game.id);
  expect(game.roundNumber).toBe(roundNumber);
  expect(round).toMatchObject({ roundNumber });
  expect(round?.guesses).toHaveLength(guesses);
});
