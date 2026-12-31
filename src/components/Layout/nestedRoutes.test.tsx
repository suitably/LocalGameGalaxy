// @vitest-environment happy-dom
/**
 * The header button of a page inside a game leads one step up, to the game, not to the hub (#2364).
 * Every nested route of the catalogue is opened under the address it is registered for. The Android
 * and the browser back button run the same action (`backNavigation.ts`, `webBack.ts`, own tests);
 * no server answers here, so the pages show their loading or error state.
 */
import { act, Suspense } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createTheme, ThemeProvider } from '@mui/material';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BackgroundPlayerProvider } from '../../context/BackgroundPlayerContext';
import { GameSettingsProvider } from '../../context/GameSettingsContext';
import { LayoutProvider } from '../../context/LayoutContext';
import { gameRegistry } from '../../lib/gameRegistry';
import { GlobalHeader } from './GlobalHeader';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

const pages = gameRegistry
  .getGames()
  .flatMap((game) =>
    (game.nestedRoutes ?? []).map((nested) => ({ ...nested, game: `/${game.route}` })),
  );

let root: Root | null = null;
const Address = () => <output>{useLocation().pathname}</output>;
const address = () => document.querySelector('output')?.textContent;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

it('knows the nested pages', () => {
  expect(pages.length).toBeGreaterThan(0);
});

it.each(pages)('$path leads back to $game', { timeout: 30000 }, async (page) => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () =>
    root?.render(
      <MemoryRouter initialEntries={[`/${page.path.replace(/:\w+/g, 'someId')}`]}>
        <ThemeProvider theme={createTheme()}>
          <LayoutProvider>
            <Address />
            <GameSettingsProvider resolveGame={() => undefined}>
              <BackgroundPlayerProvider>
                <GlobalHeader />
              </BackgroundPlayerProvider>
            </GameSettingsProvider>
            <Suspense fallback={<i id="loading" />}>
              <Routes>
                <Route path={page.path} element={page.component} />
                <Route path="*" element={null} />
              </Routes>
            </Suspense>
          </LayoutProvider>
        </ThemeProvider>
      </MemoryRouter>,
    ),
  );
  // React shows a lazy page only when an `act` ends, so the wait is around it
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(document.getElementById('loading')).toBeNull();
  }, 20000);
  if (address() === page.game) return; // an old address that redirects to the game

  const back = document.querySelector<HTMLElement>('header button[aria-label="common.back"]');
  expect(back, 'the header shows the back arrow').not.toBeNull();
  act(() => back?.click());
  expect(address()).toBe(page.game);
});
