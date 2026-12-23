// @vitest-environment happy-dom
/** #1300: a game that loads slowly must not replace the one opened after it. */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveTableGame, type ResolvedTable } from './logic/gameSource';
import { validateAndSanitizeGame } from './logic/gameValidator';
import { saveTabletopSession } from './logic/tabletopStorage';
import { SCRIPTED_GAME_IDS } from './scripted/logic/scriptRegistry';
import { TabletopGame } from './TabletopGame';
import type { TabletopGameState } from './logic/tabletopReducer';

vi.mock('react-i18next', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }), initReactI18next: { type: '3rdParty', init: () => {} } };
});
vi.mock('../../lib/i18n', () => ({ default: { t: (key: string) => key, language: 'en' } }));
vi.mock('../../context/titleContextCore', () => ({ usePageTitle: () => {} }));
vi.mock('./logic/gameSource', () => ({ resolveTableGame: vi.fn() }));
vi.mock('./logic/serverMedia', () => ({
  refreshServerMedia: vi.fn(async (_id: string, game: object) => ({ ...game, name: 'Refreshed' })),
}));
vi.mock('./logic/tabletopStorage', async (original) => ({
  ...(await original<typeof import('./logic/tabletopStorage')>()),
  saveTabletopSession: vi.fn(() => Promise.resolve()),
}));
vi.mock('./hooks/useAssetUrls', async () => {
  const { createContext } = await import('react');
  return { AssetUrlContext: createContext(null), useAssetUrls: () => null };
});
vi.mock('./components/editor/TabletopEditor', () => ({
  TabletopEditor: ({ state }: { state: TabletopGameState }) => <p>table: {state.game.name}</p>,
}));
vi.mock('./components/surface/HandDockStrip', () => ({ HandDockStrip: () => null }));
vi.mock('./components/views/TabletopPassAndPlay', () => ({ TabletopPassAndPlay: () => null }));
vi.mock('./components/views/TableGameMenu', () => ({ TableGameMenu: () => null }));
vi.mock('./components/views/TabletopLobbyView', () => ({
  TabletopLobbyView: () => <p>lobby</p>,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const AUTOSAVE_MS = 1000;
const resolved = (id: string, fields = {}): ResolvedTable => ({
  game: validateAndSanitizeGame({ id, name: `Game ${id}`, ...fields }),
  origin: 'server',
  startedFrom: 'original',
  freshFromServer: true,
});

let answer: Record<string, (table: ResolvedTable | null) => void>;
let navigate: NavigateFunction;
let root: Root;
let page: HTMLElement;

function Page() {
  const go = useNavigate();
  useEffect(() => {
    navigate = go;
  });
  return <TabletopGame />;
}
const go = (query: string) => act(async () => navigate({ search: query }));
const arrive = (id: string, table: ResolvedTable | null) => act(async () => answer[id](table));
const waitForAutosave = () => act(async () => vi.advanceTimersByTime(AUTOSAVE_MS));
const saved = () =>
  vi.mocked(saveTabletopSession).mock.calls.map(([key, game]) => `${key} → ${game.name}`);

describe('opening another game while one still loads (#1300)', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    answer = {};
    vi.mocked(resolveTableGame).mockImplementation(
      (id) => new Promise((resolve) => (answer[id] = resolve)),
    );
    page = document.createElement('div');
    root = createRoot(page);
    await act(async () =>
      root.render(
        <MemoryRouter initialEntries={['/?local=1&gameId=A']}>
          <Page />
        </MemoryRouter>,
      ),
    );
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
  });

  it('shows and saves the game that was opened', async () => {
    await arrive('A', resolved('A'));
    await waitForAutosave();
    expect(page.textContent).toBe('table: Game A');
    expect(saved()).toEqual(['local:A → Game A']);
  });

  it('gives a resumed table the current images of the server (#1329)', async () => {
    await arrive('A', { ...resolved('A'), startedFrom: 'session', freshFromServer: false });
    expect(page.textContent).toBe('table: Refreshed');
  });

  it('keeps the second game and its progress when the first one arrives late', async () => {
    await go('');
    expect(page.textContent).toBe('lobby');
    await go('?local=1&gameId=B');
    await arrive('B', resolved('B'));
    await waitForAutosave();

    await arrive('A', resolved('A'));
    await waitForAutosave();

    expect(page.textContent).toBe('table: Game B');
    expect(saved()).toEqual(['local:B → Game B']);
  });

  it('keeps waiting for the second game when the first one arrives before it', async () => {
    await go('?local=1&gameId=B');
    await arrive('A', resolved('A'));
    await waitForAutosave();
    expect(page.textContent).not.toContain('Game A');

    await arrive('B', resolved('B'));
    expect(page.textContent).toBe('table: Game B');
  });

  it('does not open the rule script of a game nobody waits for', async () => {
    await go('?local=1&gameId=B');
    await arrive('B', resolved('B'));

    await arrive('A', resolved('A', { ruleScript: SCRIPTED_GAME_IDS[0] }));
    expect(page.textContent).toBe('table: Game B');
  });
});
