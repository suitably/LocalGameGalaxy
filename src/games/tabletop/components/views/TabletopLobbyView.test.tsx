// @vitest-environment happy-dom
/** #2485: the Spieltisch lists the own and imported games only, on the tiles of the hub. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ThemeProvider } from '@mui/material';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { hubGames, hubTools } from '../../../../lib/catalog/views';
import { appTheme } from '../../../../lib/theme';
import { listTabletopGames } from '../../logic/tabletopStorage';
import type { TabletopGameSummary } from '../../logic/types';
import { TabletopLobbyView } from './TabletopLobbyView';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
vi.mock('../../logic/tabletopStorage', async (original) => ({
  ...(await original<typeof import('../../logic/tabletopStorage')>()),
  listTabletopGames: vi.fn(),
}));
vi.mock('../manager/GameManagerDialog', () => ({
  GameManagerDialog: ({ open, onClose }: { open: boolean; onClose: () => void }) =>
    open && <button onClick={onClose}>close manager</button>,
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const list = vi.mocked(listTabletopGames);
const own = (id: string, supportedModes: TabletopGameSummary['supportedModes']) =>
  ({ id, name: `Own ${id}`, minPlayers: 2, maxPlayers: 4, supportedModes }) as TabletopGameSummary;
const both = own('both', ['party_multi_device', 'local_pass_and_play']);

let root: Root;
let page: HTMLElement;
const onOpen = vi.fn();
const show = () =>
  act(async () =>
    root.render(
      <ThemeProvider theme={appTheme}>
        <TabletopLobbyView onOpen={onOpen} />
      </ThemeProvider>,
    ),
  );
const tiles = () => [...page.querySelectorAll('h2')].map((h) => h.textContent);
const press = (label: string) =>
  act(async () =>
    [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(label))!.click(),
  );

beforeEach(() => {
  vi.clearAllMocks();
  page = document.body.appendChild(document.createElement('div'));
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

it('shows the own games and none that has a tile on the hub', async () => {
  list.mockResolvedValue([both, own('solo', ['solo'])]);
  await show();
  expect(tiles()).toEqual(['Own both', 'Own solo']);
  for (const entry of [...hubGames(), ...hubTools()]) {
    expect(page.textContent).not.toContain(entry.titleKey);
  }
});

it('asks how to play only where there is a choice', async () => {
  list.mockResolvedValue([both, own('solo', ['solo'])]);
  await show();
  await press('Own solo');
  expect(onOpen).toHaveBeenLastCalledWith('/games/tabletop?local=1&gameId=solo');
  await press('Own both');
  expect(onOpen).toHaveBeenCalledTimes(1);
  await press('games.tabletop.mode_own_devices');
  expect(onOpen).toHaveBeenLastCalledWith('/party?launch=tabletop&gameId=both');
});

it('leads to the import while there is no own game, and shows the game afterwards', async () => {
  list.mockResolvedValueOnce([]);
  await show();
  expect(page.textContent).toContain('games.tabletop.no_own_games');
  await press('games.tabletop.manage_games');
  list.mockResolvedValueOnce([both]);
  await press('close manager');
  expect(tiles()).toEqual(['Own both']);
  expect(page.textContent).not.toContain('games.tabletop.no_own_games');
});

it('says that the own games could not be loaded', async () => {
  list.mockRejectedValueOnce(new Error('blocked'));
  await show();
  expect(page.textContent).toContain('party.custom_tabletop_failed');
  expect(page.textContent).not.toContain('games.tabletop.no_own_games');
});
