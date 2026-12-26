// @vitest-environment happy-dom
/** #2135: a move is done once it is stored; without a broker the mailbox takes 10 s to answer. */
import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { until } from '../../../modules/sync/testing/testPhones';
import { LocalGameEngine } from '../logic/engine';
import { guessArtMailbox } from '../logic/guessArtMailbox';
import { playerAssignment } from '../logic/playerAssignment';
import { sendTurnPush } from '../logic/turnPush';
import type { GameSnapshot } from '../logic/types';
import { useCompletedRound } from './useCompletedRound';
import { useGuessArtGame } from './useGuessArtGame';

vi.mock('mqtt', async () => {
  const { fakeMqttModule } = await import('../../../modules/sync/testing/fakeMqttBroker');
  return fakeMqttModule;
});
vi.mock('../../../lib/i18n', () => ({ default: { t: (key: string) => key, language: 'en' } }));
vi.mock('../logic/turnPush', async (original) => ({
  ...(await original<typeof import('../logic/turnPush')>()),
  sendTurnPush: vi.fn(async () => true),
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const SCENE = JSON.stringify({ elements: [{ id: 'e1' }], appState: {}, files: {} });
let root: Root;
let gameId: string;
let playerIds: string[];
let shown: ReturnType<typeof useGuessArtGame> & {
  completed: ReturnType<typeof useCompletedRound>;
};
/** What the mailbox was given, and the answers it still owes. */
let published: GameSnapshot[];
let answers: { resolve: (sent: boolean) => void; reject: (err: Error) => void }[];

async function openGame() {
  const Game = () => {
    const game = useGuessArtGame(gameId, 'en');
    const completed = useCompletedRound(game.game, game.round, game.submitGuess, game.refresh);
    shown = { ...game, completed };
    return null;
  };
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Game />));
  await until(() => shown.round?.status === 'selecting');
}

/** Runs a move; fails if it does not end while the mailbox has not answered. */
async function finishes<T>(move: () => Promise<T>): Promise<T> {
  let result!: T;
  await act(async () => {
    const late = new Promise<never>((_, fail) =>
      setTimeout(() => fail(new Error('The move waits for the mailbox')), 1500),
    );
    result = await Promise.race([move(), late]);
  });
  return result;
}
const pickWord = () => finishes(() => shown.selectWord({ word: 'Dog', languageCode: 'en' }));
const draw = () => finishes(() => shown.submitDrawing(SCENE));

beforeEach(async () => {
  published = [];
  answers = [];
  vi.mocked(sendTurnPush).mockClear();
  vi.spyOn(guessArtMailbox, 'publish').mockImplementation((_id, snapshot) => {
    published.push(snapshot);
    return new Promise((resolve, reject) => answers.push({ resolve, reject }));
  });
  const game = await LocalGameEngine.createGame({ players: ['Anna', 'Ben'], language: 'en' });
  gameId = game.id;
  playerIds = game.players.map((p) => p.id);
  await openGame();
});
afterEach(() => {
  act(() => root.unmount());
  vi.restoreAllMocks();
});

it('opens the success dialog although the mailbox does not answer', async () => {
  await pickWord();
  await draw();
  expect(await finishes(() => shown.completed.handleGuessSubmit('Dog'))).toEqual({ correct: true });
  expect(shown.completed.open).toBe(true);
  expect(shown.completed.completed).toMatchObject({ word: 'Dog', roundNumber: 1 });
  expect(shown.round).toMatchObject({ status: 'selecting', roundNumber: 2 });
});

it('is ready for the next step after a word, a hint and a drawing', async () => {
  await pickWord();
  expect(shown).toMatchObject({ loading: false, round: { status: 'drawing' } });
  await draw();
  expect(shown).toMatchObject({ loading: false, round: { status: 'guessing' } });
  await finishes(() => shown.requestHint());
  expect(shown.round?.hintLevel).toBe(1);
  expect(published.map((s) => s.round?.status)).toEqual(['drawing', 'guessing', 'guessing']);
});

it('tells the next player only after the state went out, also when that failed', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  await pickWord();
  await draw();
  expect(sendTurnPush).not.toHaveBeenCalled();
  await act(async () => answers[1].resolve(true));
  expect(sendTurnPush).toHaveBeenCalledTimes(1);
  expect(sendTurnPush).toHaveBeenLastCalledWith(
    expect.objectContaining({ actionType: 'guess', targetPlayerId: playerIds[1] }),
  );

  await finishes(() => shown.submitGuess('Dog'));
  expect(sendTurnPush).toHaveBeenCalledTimes(1);
  await act(async () => answers[2].reject(new Error('no broker')));
  expect(sendTurnPush).toHaveBeenCalledTimes(2);
  expect(sendTurnPush).toHaveBeenLastCalledWith(
    expect.objectContaining({ actionType: 'draw', actorId: playerIds[1] }),
  );
  expect(shown.error).toBeNull();
});

it('gives a turn played here back at once, not when the mailbox answers', async () => {
  await pickWord();
  playerAssignment.claimTurnTemporary(gameId, playerIds[0]);
  await draw();
  expect(playerAssignment.isTurnClaimedTemporarily(gameId, playerIds[0])).toBe(false);
  await act(async () => answers[1].resolve(false));
  expect(sendTurnPush).toHaveBeenLastCalledWith(expect.objectContaining({ temporaryClaim: true }));
});
