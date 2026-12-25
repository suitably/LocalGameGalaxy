// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ThemeProvider } from '@mui/material/styles';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import { noteAppStart } from './features/party/logic/stammtischStart';
import { GameSettingsProvider } from './context/GameSettingsContext';
import { LayoutProvider } from './context/LayoutContext';
import { TitleProvider } from './context/TitleContext';
import { baseTheme } from './lib/theme';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

vi.mock('./features/hub/Hub', () => ({ Hub: () => null }));
vi.mock('./features/party/logic/stammtischStart', () => ({ noteAppStart: vi.fn() }));

let root: Root;
let box: HTMLElement;
const Address = () => <output>{useLocation().pathname}</output>;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  vi.unstubAllGlobals();
});

const open = (path: string) =>
  act(async () =>
    root.render(
      <ThemeProvider theme={baseTheme}>
        <MemoryRouter initialEntries={[path]}>
          <TitleProvider>
            <LayoutProvider>
              <GameSettingsProvider resolveGame={() => undefined}>
                <App />
                <Address />
              </GameSettingsProvider>
            </LayoutProvider>
          </TitleProvider>
        </MemoryRouter>
      </ThemeProvider>,
    ),
  );

it.each(['/nope', '/games/party', '/games/kniffel/nope'])(
  'an unknown address (%s) says so under the header and leads to the games (#1289)',
  async (path) => {
    await open(path);
    expect(box.querySelector('header')).not.toBeNull();
    expect(box.querySelector('h1')?.textContent).toBe('hub.notFound.title');
    const toGames = [...box.querySelectorAll('button')].find(
      (b) => b.textContent === 'hub.notFound.toGames',
    );
    await act(async () => toGames?.click());
    expect(box.querySelector('output')?.textContent).toBe('/');
  },
);

it.each([
  { path: '/', onHub: true },
  { path: '/nope', onHub: false },
  { path: '/#/games/kniffel', onHub: false }, // an address in the fragment, as invite links have
])('notes whether the session starts on the hub: $path (#1582)', async ({ path, onHub }) => {
  vi.mocked(noteAppStart).mockClear();
  await open(path);
  expect(noteAppStart).toHaveBeenCalledExactlyOnceWith(onHub);
});
