// @vitest-environment happy-dom
/** #2520: a game over days from before #662 has no key. It says so, is shared again and goes on. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fakeBroker, isCiphertextOnly } from '../../modules/sync/testing/fakeMqttBroker';
import { TestPhones, until } from '../../modules/sync/testing/testPhones';
import type { GameSnapshot } from './logic/types';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('react-i18next', async (original) => {
  const translation = { t: (key: string) => key, i18n: { language: 'en' } }; // the same `t` every time
  return { ...(await original<object>()), useTranslation: () => translation };
});
vi.mock('../../hooks/useBreakpoint', () => ({ useIsPhone: () => true, useIsDesktop: () => false }));
vi.mock('../../lib/i18n', () => ({ default: { t: (key: string) => key, language: 'en' } }));
vi.mock('./components/ExcalidrawViewer', () => ({ ExcalidrawViewer: () => <p>DRAWING</p> }));

const loadApp = async () => ({
  ...(await import('../../context/TitleContext')),
  ...(await import('../../context/LayoutContext')),
  ...(await import('./GuessArtGame')),
  ...(await import('./logic/engine')),
  ...(await import('../../modules/player-management')),
  ...(await import('../../modules/sync/roomKeys')),
});
type App = Awaited<ReturnType<typeof loadApp>>;

const SCENE = JSON.stringify({ elements: [{ id: 'e1' }], appState: {}, files: {} });
let phones: TestPhones;
let host: HTMLElement;
let root: Root | null = null;
let gameId: string;
const copied: string[] = [];

const seen = () => host.textContent ?? '';
const sent = () => fakeBroker.on(`lgg/ga/${gameId}`);

function closeApp() {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  phones.close();
}
/** Opens `link` on the phone; without one the game itself, as a turn notification does. */
async function openApp(phone: string, link = `#/games/guessart?gameId=${gameId}`): Promise<App> {
  if (root) closeApp();
  window.location.hash = link.slice(link.indexOf('#'));
  const app = await phones.open(phone, loadApp);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <MemoryRouter>
        <app.TitleProvider>
          <app.LayoutProvider>
            <app.GuessArtGame />
          </app.LayoutProvider>
        </app.TitleProvider>
      </MemoryRouter>,
    ),
  );
  return app;
}
async function tapButton(name: string) {
  const find = () =>
    [...document.querySelectorAll('button')].filter((b) =>
      [b.textContent, b.getAttribute('aria-label')].includes(name),
    );
  await until(() => find().length > 0);
  await act(async () => find().at(-1)!.click());
}
/** Anna follows the notice and copies Ben's link. */
async function shareAgain(): Promise<string> {
  await openApp('anna');
  await until(() => seen().includes('common.shareAgainHost'));
  expect(sent()).toEqual([]);
  await tapButton('common.shareAgainButton');
  await tapButton('common.copyLink');
  await until(() => copied.length > 0);
  await until(() => sent().length > 0, 12_000); // once caught up
  expect(isCiphertextOnly(sent()[0], ['Anna'])).toBe(true);
  expect(seen()).not.toContain('common.shareAgainHost');
  return copied[0];
}

/** Anna drew; Ben guessed and drew for the next round, which never reached her. */
beforeEach(async () => {
  copied.length = 0;
  vi.stubGlobal('fetch', async () => new Response('{}'));
  vi.spyOn(navigator, 'clipboard', 'get').mockReturnValue({
    writeText: async (text: string) => void copied.push(text),
  } as unknown as Clipboard);
  phones = new TestPhones();
  const anna = await phones.open('anna', loadApp);
  const created = await anna.LocalGameEngine.createGame({
    players: ['Anna', 'Ben'],
    language: 'en',
  });
  gameId = created.id;
  const benId = created.players[1].id;
  await anna.LocalGameEngine.updateGameDetails(gameId, {
    players: (stored) => anna.inviteSeat(stored, benId),
  });
  await anna.LocalGameEngine.selectWord(gameId, { word: 'Dog', languageCode: 'en' });
  const drawn = await anna.LocalGameEngine.submitDrawing(gameId, SCENE);

  const ben = await phones.open('ben', loadApp);
  await ben.LocalGameEngine.importSnapshot(drawn);
  const joined: GameSnapshot = await ben.LocalGameEngine.updateGameDetails(gameId, {
    players: (stored) => ben.joinSeatFromLink(stored, benId) ?? stored,
  });
  await ben.LocalGameEngine.submitGuess(gameId, 'dog');
  await ben.LocalGameEngine.selectWord(gameId, { word: 'Cat', languageCode: 'en' });
  await ben.LocalGameEngine.submitDrawing(gameId, SCENE);

  const again = await phones.open('anna', loadApp);
  await again.LocalGameEngine.importSnapshot(joined);
});
afterEach(() => {
  closeApp();
  fakeBroker.live = false;
  window.location.hash = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("goes on from the new link, also with Ben's drawing that had not arrived", async () => {
  await openApp('ben');
  await until(() => seen().includes('common.shareAgainGuest'));
  expect(seen()).not.toContain('common.shareAgainButton');

  const link = await shareAgain();
  const before = sent().length;
  await openApp('ben', link);
  await until(() => seen().includes('DRAWING'));
  expect(seen()).not.toContain('common.shareAgainGuest');
  await until(() => sent().length > before, 12_000); // once caught up

  const { LocalGameEngine } = await openApp('anna');
  await until(async () => (await LocalGameEngine.getGameSnapshot(gameId)).game.roundNumber === 2);
  const { round } = await LocalGameEngine.getGameSnapshot(gameId);
  expect(round).toMatchObject({ status: 'guessing', canvasData: SCENE });
  expect(seen()).not.toContain('common.shareAgainHost');
}, 30_000);

it('the short link of a QR code finds the game on the broker', async () => {
  const link = (await shareAgain()).replace(/&data=[^&]*/, '');
  expect(link).toMatch(/&key=[\w-]{43}$/);
  const { LocalGameEngine } = await openApp('bens-tablet', link);
  await until(() => LocalGameEngine.getGameSnapshot(gameId).then(Boolean, () => false));
  expect((await LocalGameEngine.getGameSnapshot(gameId)).game.players[1].name).toBe('Ben');
}, 30_000);
