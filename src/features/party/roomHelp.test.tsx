// @vitest-environment happy-dom
/**
 * A guest who joins a running room can open the rules (#2361): every game the lobby can start has
 * "How to play" in its header, already while the room is connecting, with a text in both languages.
 *
 * Not covered: the Game Table, whose games bring their own rules (`headerMenu.test.ts`).
 */
import { act, Suspense, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ThemeProvider } from '@mui/material/styles';
import { MemoryRouter } from 'react-router-dom';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import de from '../../../public/locales/de/translation.json';
import en from '../../../public/locales/en/translation.json';
import { GameAppProviders } from '../../components/Layout/GameAppProviders';
import { GameSettingsProvider } from '../../context/GameSettingsContext';
import { LayoutProvider } from '../../context/LayoutContext';
import { useHeaderLayout, type MenuItem } from '../../context/headerLayoutContextCore';
import { TitleProvider } from '../../context/TitleContext';
import { ROUTE_GAMES } from '../../lib/catalog/entries';
import { partyGameRoute } from '../../lib/catalog/views';
import { baseTheme } from '../../lib/theme';

/** No broker: every room stays at "connecting", as on a guest's phone right after joining. */
vi.mock('mqtt', () => {
  const client: Record<string, unknown> = { connected: false };
  for (const method of [
    'on',
    'once',
    'off',
    'removeListener',
    'subscribe',
    'unsubscribe',
    'publish',
  ])
    client[method] = () => client;
  client.end = () => client;
  client.reconnect = () => client;
  const connect = () => client;
  return { default: { connect }, connect };
});

/** The note game opens its sound at once, and happy-dom has no Web Audio: a context that stays silent. */
class SilentAudioContext {
  currentTime = 0;
  sampleRate = 1;
  destination = {};
  createGain = () => ({ gain: { value: 1 }, connect: () => {} });
  createDynamicsCompressor = () => ({ connect: () => {} });
  createBuffer = () => ({ getChannelData: () => new Float32Array(1) });
  close = () => Promise.resolve();
}

const GAMES = ROUTE_GAMES.filter((game) => game.party);

const i18n = createInstance();
beforeAll(async () => {
  await i18n.use(initReactI18next).init({
    lng: 'en',
    resources: { en: { translation: en }, de: { translation: de } },
    interpolation: { escapeValue: false },
  });
});

let root: Root;
let items: MenuItem[] = [];
const Header = () => {
  const { menuItems } = useHeaderLayout();
  useEffect(() => {
    items = menuItems;
  });
  return null;
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', () => Promise.reject(new Error('no network')));
  vi.stubGlobal('AudioContext', SilentAudioContext);
  localStorage.clear();
  items = [];
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

it.each(['en', 'de'].flatMap((language) => GAMES.map((game) => [game.id, language] as const)))(
  '%s tells a guest in its party room how to play (%s)',
  async (id, language) => {
    await i18n.changeLanguage(language);
    const game = GAMES.find((g) => g.id === id)!;
    const url = partyGameRoute(game.party!.gameType, {
      roomId: 'ABCD',
      isHost: false,
      seat: 1,
      spectator: false,
      trackers: [],
    })!;
    window.history.replaceState(null, '', url);
    root = createRoot(document.body.appendChild(document.createElement('div')));
    await act(async () =>
      root.render(
        <I18nextProvider i18n={i18n}>
          <ThemeProvider theme={baseTheme}>
            <MemoryRouter initialEntries={[url]}>
              <TitleProvider>
                <LayoutProvider>
                  <GameSettingsProvider resolveGame={() => undefined}>
                    <Header />
                    <GameAppProviders>
                      <Suspense>{game.component}</Suspense>
                    </GameAppProviders>
                  </GameSettingsProvider>
                </LayoutProvider>
              </TitleProvider>
            </MemoryRouter>
          </ThemeProvider>
        </I18nextProvider>,
      ),
    );
    const name = language === 'de' ? 'So wird gespielt' : 'How to play';
    const entry = () => items.find((item) => item.label === name);
    // The page's code loads first
    await vi.waitFor(
      async () => {
        await act(async () => {});
        expect(entry()).toBeDefined();
      },
      { timeout: 15_000 },
    );
    // Not the only dialog: Melodiq welcomes a new phone with its profile
    const rules = () =>
      [...document.querySelectorAll('[role="dialog"]')].find((dialog) =>
        dialog.querySelector('h2')?.textContent?.includes(name),
      );
    expect(rules()).toBeUndefined();
    await act(async () => entry()!.action());
    const dialog = rules()!;
    expect(dialog.querySelectorAll('li').length).toBeGreaterThanOrEqual(3);
    expect(dialog.textContent).not.toContain('games.');
  },
  30_000,
);
