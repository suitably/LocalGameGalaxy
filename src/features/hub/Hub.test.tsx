// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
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

const Page = () => {
  const { pathname, search } = useLocation();
  useRecordPlayed();
  return <output>{pathname + search}</output>;
};
/** Opens the app at `path`, as after a fresh start. */
const visit = (path: string) => {
  act(() => root?.unmount());
  root = createRoot(host);
  act(() =>
    root.render(
      <ThemeProvider theme={appTheme}>
        <MemoryRouter initialEntries={[path]}>
          <Page />
          <Routes>
            <Route path="/" element={<Hub />} />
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
