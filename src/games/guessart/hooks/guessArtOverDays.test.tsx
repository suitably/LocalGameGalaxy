// @vitest-environment happy-dom
/** The Storyteller check of #1381 for Draw & Guess: an old copy never replaces the newest drawing. */
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../../../lib/storage';
import { fakeBroker } from '../../../modules/sync/testing/fakeMqttBroker';
import { TestPhones, until, untilAllSent } from '../../../modules/sync/testing/testPhones';
import type { GameSnapshot } from '../logic/types';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('../../../lib/i18n', () => ({ default: { t: (key: string) => key, language: 'en' } }));

const loadApp = async () => ({
  ...(await import('./useGuessArtGame')),
  ...(await import('./useGuessArtLobby')),
  ...(await import('../logic/engine')),
  ...(await import('../logic/guessArtMailbox')),
  ...(await import('../../../modules/player-management')),
  ...(await import('../../../modules/sync/roomKeys')),
});

const KEY = 'A'.repeat(43);
const SCENE = JSON.stringify({ elements: [{ id: 'e1' }], appState: {}, files: {} });
let phones: TestPhones;
let root: Root | null = null;
let gameId: string;
let linked: GameSnapshot;
let shownStatus: string | undefined;
let guess: (word: string) => Promise<unknown>;

/** To check that the open app sent nothing (more). */
const allSent = ({ guessArtMailbox, LocalGameEngine }: Awaited<ReturnType<typeof loadApp>>) =>
  untilAllSent(guessArtMailbox, () => LocalGameEngine.updateGameDetails(gameId, {}));
/** The list has read the kept state of the game. */
async function listIsCurrent() {
  await until(() => fakeBroker.isSubscribed(`lgg/ga/${gameId}`));
  await act(() => fakeBroker.idle());
}

/** Opens the game directly, as a turn notification does. */
async function openGame(phone: string) {
  const app = await phones.open(phone, loadApp);
  const { useGuessArtGame } = app;
  const Game = () => {
    const { round, submitGuess } = useGuessArtGame(gameId, 'en');
    shownStatus = round?.status;
    guess = submitGuess;
    return null;
  };
  root = createRoot(document.createElement('div'));
  await act(async () => root!.render(<Game />));
  return app;
}

/** Opens the game from the list, which has already read the kept state of every game. */
async function openFromLobby(phone: string) {
  const app = await phones.open(phone, loadApp);
  const { useGuessArtGame, useGuessArtLobby } = app;
  let tapGame = () => {};
  const App = () => {
    const [openId, setOpenId] = useState<string | null>(null);
    tapGame = () => setOpenId(gameId);
    useGuessArtLobby();
    useGuessArtGame(openId, 'en');
    return null;
  };
  root = createRoot(document.createElement('div'));
  await act(async () => root!.render(<App />));
  await listIsCurrent();
  await act(async () => tapGame());
  return app;
}

function closeApp() {
  act(() => root?.unmount());
  root = null;
  phones.close();
}

async function keptState(): Promise<GameSnapshot> {
  const { guessArtMailbox, setRoomKey } = await phones.open('looker', loadApp);
  setRoomKey(gameId, KEY, 'local');
  return new Promise((done) => guessArtMailbox.subscribe(gameId, (snapshot) => done(snapshot)));
}

/** Ben opened Anna's link once; then she drew and closed the app. */
beforeEach(async () => {
  phones = new TestPhones();
  const anna = await phones.open('anna', loadApp);
  const { id, players } = await anna.LocalGameEngine.createGame({
    players: ['Anna', 'Ben'],
    language: 'en',
  });
  gameId = id;
  anna.setRoomKey(gameId, KEY, 'local');
  linked = await anna.LocalGameEngine.updateGameDetails(gameId, {
    players: (stored) => anna.inviteSeat(stored, players[1].id),
  });

  const ben = await phones.open('ben', loadApp);
  ben.setRoomKey(gameId, KEY, 'local');
  await ben.LocalGameEngine.importSnapshot(linked);
  const joined = await ben.LocalGameEngine.updateGameDetails(gameId, {
    players: (stored) => ben.joinSeatFromLink(stored, players[1].id) ?? stored,
  });

  const again = await phones.open('anna', loadApp);
  await again.LocalGameEngine.importSnapshot(joined);
  await again.LocalGameEngine.selectWord(gameId, { word: 'Dog', languageCode: 'en' });
  const drawn = await again.LocalGameEngine.submitDrawing(gameId, SCENE);
  await again.guessArtMailbox.publish(gameId, drawn);
});
afterEach(() => {
  closeApp();
  fakeBroker.live = false;
});

it("passes new notification settings on without undoing Anna's drawing", async () => {
  phones.store('ben', STORAGE_KEYS.NTFY_TOPIC, 'bens-new-topic');
  const before = fakeBroker.published.length;
  await openGame('ben');
  await until(() => shownStatus === 'guessing');
  await until(() => fakeBroker.published.length > before);
  closeApp();
  const { game, round } = await keptState();
  expect(round?.status).toBe('guessing');
  expect(game.players[1].ntfyTopic).toBe('bens-new-topic');
});

it('a phone that is ahead repairs the shared game when it opens it', async () => {
  const old = await phones.open('old-version', loadApp);
  old.setRoomKey(gameId, KEY, 'local');
  await old.guessArtMailbox.publish(gameId, linked);
  const before = fakeBroker.published.length;
  const app = await openGame('anna');
  await until(() => fakeBroker.published.length > before);
  await allSent(app);
  expect(fakeBroker.published.length).toBe(before + 1);
  closeApp();
  expect((await keptState()).round?.status).toBe('guessing');
});

it('a phone that is ahead repairs the shared game also when it opens it from the list', async () => {
  const old = await phones.open('old-version', loadApp);
  old.setRoomKey(gameId, KEY, 'local');
  await old.guessArtMailbox.publish(gameId, linked);
  const before = fakeBroker.published.length;
  const app = await openFromLobby('anna');
  await until(() => fakeBroker.published.length > before);
  await allSent(app);
  expect(fakeBroker.published.length).toBe(before + 1);
  closeApp();
  expect((await keptState()).round?.status).toBe('guessing');
}, 15_000);

it('also when the game is opened while the list still reads the kept state (#2520)', async () => {
  const old = await phones.open('old-version', loadApp);
  old.setRoomKey(gameId, KEY, 'local');
  await old.guessArtMailbox.publish(gameId, linked);
  const before = fakeBroker.published.length;
  const app = await phones.open('anna', loadApp);
  const { LocalGameEngine, useGuessArtGame, useGuessArtLobby } = app;
  const importSnapshot = LocalGameEngine.importSnapshot.bind(LocalGameEngine);
  let opened = () => {};
  const isOpen = new Promise<void>((done) => (opened = done));
  const reads = vi.spyOn(LocalGameEngine, 'importSnapshot').mockImplementation(async (...args) => {
    await isOpen;
    return importSnapshot(...args);
  });
  let tapGame = () => {};
  const App = () => {
    const [openId, setOpenId] = useState<string | null>(null);
    tapGame = () => setOpenId(gameId);
    useGuessArtLobby();
    useGuessArtGame(openId, 'en');
    return null;
  };
  root = createRoot(document.createElement('div'));
  await act(async () => root!.render(<App />));
  await until(() => reads.mock.calls.length > 0);
  await act(async () => tapGame());
  await act(async () => opened());
  await until(() => fakeBroker.published.length > before, 12_000);
  closeApp();
  expect((await keptState()).round?.status).toBe('guessing');
}, 20_000);

it("the round Ben guessed is finished in Anna's history too (#1388)", async () => {
  await openGame('ben');
  await until(() => shownStatus === 'guessing');
  await act(async () => void (await guess('cat')));
  await act(async () => void (await guess('dog')));
  closeApp();

  await openGame('anna');
  await until(() => shownStatus === 'selecting');
  closeApp();
  const { LocalGameEngine } = await phones.open('anna', loadApp);
  const rounds = await LocalGameEngine.listRounds(gameId, 'en');
  expect(rounds.find((r) => r.roundNumber === 1)).toMatchObject({
    status: 'completed',
    guesses: ['cat', 'dog'],
    canvasData: SCENE,
  });
});
