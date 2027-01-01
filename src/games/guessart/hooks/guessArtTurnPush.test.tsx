// @vitest-environment happy-dom
/** #2166: Anna hears about Ben's drawing, also when he made it without internet and closed the app. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fakeBroker } from '../../../modules/sync/testing/fakeMqttBroker';
import { TestPhones, until, untilAllSent } from '../../../modules/sync/testing/testPhones';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('../../../lib/i18n', () => ({ default: { t: (key: string) => key, language: 'en' } }));

const loadApp = async () => ({
  ...(await import('./useGuessArtGame')),
  ...(await import('./useGuessArtLobby')),
  ...(await import('../logic/engine')),
  ...(await import('../logic/guessArtMailbox')),
  ...(await import('../../../modules/player-management')),
  ...(await import('../../../lib/push/pushSettings')),
  ...(await import('../../../modules/sync/roomKeys')),
});
type App = Awaited<ReturnType<typeof loadApp>>;

const SCENE = JSON.stringify({ elements: [{ id: 'e1' }], appState: {}, files: {} });
let phones: TestPhones;
let root: Root | null = null;
let gameId: string;
let shown: ReturnType<App['useGuessArtGame']>;
/** Topics of the pushes that went out, and whether the push server answers. */
let pushes: string[];
let pushServerUp: boolean;

const statesSent = () => fakeBroker.on(`lgg/ga/${gameId}`).length;

async function open(use: (app: App) => void) {
  const app = await phones.open('ben', loadApp);
  const Screen = () => {
    use(app);
    return null;
  };
  root = createRoot(document.createElement('div'));
  await act(async () => root!.render(<Screen />));
  return app;
}
async function openGame() {
  const app = await open(({ useGuessArtGame }) => {
    shown = useGuessArtGame(gameId, 'en');
  });
  await until(() => shown.round !== null);
  return app;
}
function closeApp() {
  act(() => root?.unmount());
  root = null;
  phones.close();
}
async function draw() {
  await act(() => shown.selectWord({ word: 'Dog', languageCode: 'en' }));
  await act(() => shown.submitDrawing(SCENE));
}
/** Without internet neither the broker nor the push server answers. */
async function drawOffline() {
  await openGame();
  pushServerUp = false;
  await act(async () => fakeBroker.setOnline(false));
  await draw();
  expect(statesSent()).toBe(0);
}

beforeEach(async () => {
  pushes = [];
  pushServerUp = true;
  vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
    if (!pushServerUp) throw new TypeError('Failed to fetch');
    if (init?.method === 'POST') pushes.push(JSON.parse(String(init.body)).topic);
    return new Response('{}');
  });
  phones = new TestPhones();
  const { ensureRoomKey, LocalGameEngine, inviteSeat } = await phones.open('ben', loadApp);
  const { id, players } = await LocalGameEngine.createGame({ players: ['Ben', 'Anna'] });
  gameId = id;
  ensureRoomKey(gameId, 'local');
  await LocalGameEngine.updateGameDetails(gameId, {
    players: (stored) =>
      inviteSeat(stored, players[1].id).map((p, i) => (i ? { ...p, ntfyTopic: 'anna' } : p)),
  });
});
afterEach(() => {
  closeApp();
  fakeBroker.live = false;
  vi.unstubAllGlobals();
});

it('once Ben opens the game again, and only once', async () => {
  await drawOffline();
  closeApp();
  pushServerUp = true;
  const app = await openGame();
  await until(() => pushes.length > 0);
  expect(statesSent()).toBe(1);
  await untilAllSent(app.guessArtMailbox, () => app.LocalGameEngine.getGameSnapshot(gameId));
  closeApp();

  await openGame();
  await act(() => new Promise((done) => setTimeout(done, 1500))); // longer than it takes to catch up
  expect(statesSent()).toBe(1);
  expect(pushes).toEqual(['anna']);
}, 20_000);

it('also when Ben only opens the list again', async () => {
  await drawOffline();
  closeApp();
  pushServerUp = true;
  await open(({ useGuessArtLobby }) => void useGuessArtLobby());
  await until(() => pushes.length > 0);
  expect(statesSent()).toBe(1);
  expect(pushes).toEqual(['anna']);
}, 15_000);

it('when the internet is back and the app stayed open', async () => {
  await drawOffline();
  pushServerUp = true;
  await act(async () => fakeBroker.setOnline(true));
  await until(() => pushes.length > 0);
  expect(pushes).toEqual(['anna']);
});

it('on the next opening, when only the push failed', async () => {
  await openGame();
  pushServerUp = false;
  await draw();
  await until(() => statesSent() === 2); // the word and the drawing
  closeApp();
  pushServerUp = true;
  await openGame();
  await until(() => pushes.length > 0);
  expect(statesSent()).toBe(2); // the broker has the drawing, and maybe a newer state by now
  expect(pushes).toEqual(['anna']);
}, 15_000);

it('nobody is told while Anna has not opened her link, and that is not tried again', async () => {
  const { LocalGameEngine, getDeviceChannels } = await openGame();
  await LocalGameEngine.updateGameDetails(gameId, {
    players: (stored) => stored.map((p, i) => (i ? { ...p, ...getDeviceChannels() } : p)),
  });
  await draw();
  await until(() => statesSent() === 2);
  closeApp();
  await openGame();
  await act(() => new Promise((done) => setTimeout(done, 1500))); // longer than it takes to catch up
  expect(statesSent()).toBe(2);
  expect(pushes).toEqual([]);
  expect(Object.keys(localStorage).filter((k) => k.includes('pending_turn_push'))).toEqual([]);
}, 15_000);
