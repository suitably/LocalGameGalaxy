// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
  type NavigateFunction,
} from 'react-router-dom';
import { ThemeProvider } from '@mui/material';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRecordPlayed } from '../../components/Layout/useRecordPlayed';
import { emptySession, sessionReducer } from '../../games/tabletop/scripted/logic/session';
import { saveSession } from '../../games/tabletop/scripted/logic/sessionStore';
import { storage } from '../../lib/storage';
import { appTheme } from '../../lib/theme';
import { Hub } from './Hub';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

let root: Root;
let host: HTMLElement;
let go: NavigateFunction;

const Page = () => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    go = navigate;
  }, [navigate]);
  useRecordPlayed();
  return <output>{pathname + search}</output>;
};
/** Opens the app at `path`, as after a fresh start. What the modules keep in memory stays; pass a fresh `HubPage` without it. */
const visit = (path: string, HubPage = Hub) => {
  act(() => root?.unmount());
  root = createRoot(host);
  act(() =>
    root.render(
      <ThemeProvider theme={appTheme}>
        <MemoryRouter initialEntries={[path]}>
          <Page />
          <Routes>
            <Route path="/" element={<HubPage />} />
            <Route path="*" element={null} />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>,
    ),
  );
};
const address = () => host.querySelector('output')?.textContent;
const recent = () =>
  [...host.querySelectorAll('section')].find((s) => s.textContent?.includes('hub.recent.title'));
const tiles = () => [...(recent()?.querySelectorAll('button') ?? [])];

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  storage.clear();
  host = document.body.appendChild(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('Played recently on the hub (#1378)', () => {
  it('is not there before anything was played', () => {
    visit('/');
    expect(host.textContent).toContain('hub.categories.party');
    expect(recent()).toBeUndefined();
  });

  it('leads back to the game opened last, first on the page', () => {
    visit('/games/darts');
    visit('/games/sudoku');
    visit('/');
    expect(host.querySelector('section')).toBe(recent());
    expect(tiles().map((b) => b.textContent)).toEqual(['games.sudoku.title', 'games.darts.title']);
    act(() => tiles()[0].click());
    expect(address()).toBe('/games/sudoku');
  });

  it('goes on with a saved card match without asking how to play', () => {
    const players = ['a', 'b', 'c'].map((id) => ({ id, name: id }));
    const start = { type: 'START', scriptId: 'skat', seed: 1, players } as const;
    saveSession('local', sessionReducer(emptySession('skat'), start));
    visit('/games/tabletop?local=1&gameId=skat');
    visit('/');
    expect(tiles()[0].textContent).toContain('hub.recent.continue');
    act(() => tiles()[0].click());
    expect(address()).toBe('/games/tabletop?local=1&gameId=skat');
  });

  it('puts the filter for a shared room behind the areas', () => {
    visit('/');
    const chips = [...host.querySelectorAll('[aria-pressed]')].map((c) => c.textContent);
    expect(chips[0]).toBe('hub.categories.all');
    expect(chips.at(-1)).toBe('hub.filter.own_devices');
  });
});

describe('The filter of the hub (#2259)', () => {
  const chip = (label: string) =>
    [...host.querySelectorAll<HTMLElement>('[aria-pressed]')].find((c) => c.textContent === label)!;
  const click = (label: string) => act(() => chip(label).click());
  const pressed = () => [...host.querySelectorAll('[aria-pressed=true]')].map((c) => c.textContent);
  const row = () => chip('hub.categories.all').parentElement!;
  const games = () => [...host.querySelectorAll('section')].map((s) => s.textContent);
  const travel = (to: string | number) =>
    act(async () => void (typeof to === 'number' ? go(to) : go(to)));
  /** The hub of an app that was just loaded: nothing in memory yet. */
  const freshHub = async () => {
    vi.resetModules();
    return (await import('./Hub')).Hub;
  };

  it.each([
    ['home', '/'],
    ['browser back', -1],
  ])('is the same after a game (%s)', async (_way, back) => {
    visit('/', await freshHub());
    click('hub.categories.party');
    click('hub.filter.own_devices');
    const before = games();
    row().scrollLeft = 140;
    row().dispatchEvent(new Event('scroll'));
    await travel('/imprint');
    expect(games()).toEqual([]);
    await travel(back);
    expect(pressed()).toEqual(['hub.categories.party', 'hub.filter.own_devices']);
    expect(games()).toEqual(before);
    expect(row().scrollLeft).toBe(140);
  });

  it('can be taken back, also for the next return', async () => {
    visit('/', await freshHub());
    click('hub.categories.party');
    click('hub.filter.own_devices');
    await travel('/imprint');
    await travel('/');
    click('hub.categories.all');
    click('hub.filter.own_devices');
    await travel('/imprint');
    await travel('/');
    expect(pressed()).toEqual(['hub.categories.all']);
  });

  it('shows all areas after a fresh start', async () => {
    visit('/', await freshHub());
    click('hub.categories.party');
    visit('/', await freshHub());
    expect(pressed()).toEqual(['hub.categories.all']);
  });
});
