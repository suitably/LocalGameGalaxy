// @vitest-environment happy-dom
/** The header buttons of the games with more than one of them: one order, one icon per meaning (#2378). */
import { act, isValidElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@mui/material/styles';
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded';
import RestartAltRoundedIcon from '@mui/icons-material/RestartAltRounded';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { splitHeaderItems } from '../../components/Layout/splitHeaderItems';
import type { MenuItem } from '../../context/headerLayoutContextCore';
import { appTheme } from '../../lib/theme';
import { CardGameHeader } from '../../games/cards/components/common/CardGameHeader';
import { DartsGame } from '../../games/darts/DartsGame';
import { KniffelGame } from '../../games/kniffel/KniffelGame';
import { KnisterGame } from '../../games/knister/KnisterGame';
import { QwixxGame } from '../../games/qwixx/QwixxGame';

const header = vi.hoisted(() => ({
  items: [] as unknown[],
  setMenuItems: (items: unknown[]) => void (header.items = items),
}));
vi.mock('../../context/headerLayoutContextCore', () => ({ useHeaderLayout: () => header }));
vi.mock('../../context/titleContextCore', () => ({ usePageTitle: () => {} }));
vi.mock('../../modules/party', async (original) => ({
  ...(await original<typeof import('../../modules/party')>()),
  useInvitePlayers: () => () => {},
}));
vi.mock('react-i18next', async (original) => {
  const t = (key: string) => key;
  return {
    ...(await original<typeof import('react-i18next')>()),
    useTranslation: () => ({ t }),
  };
});

let cleanup = () => {};
/** What a desktop shows, in its order. */
const buttons = (game: ReactElement): MenuItem[] => {
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  cleanup = () => act(() => root.unmount());
  act(() =>
    root.render(
      <ThemeProvider theme={appTheme}>
        <MemoryRouter>{game}</MemoryRouter>
      </ThemeProvider>,
    ),
  );
  return splitHeaderItems(header.items as MenuItem[], { isDesktop: true, isPhone: false }).toolbar;
};
const labels = (items: MenuItem[]) => items.map((i) => i.label);
const icon = (items: MenuItem[], label: string) => {
  const found = items.find((i) => i.label === label)?.icon;
  return isValidElement(found) ? found.type : undefined;
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

const PLAYERS = ['common.passAndPlay.players', 'party.invite_players'];

it.each([
  ['Five Dice', 'games.kniffel.new_game', <KniffelGame />],
  ['Dice Grid', 'games.knister.new_game', <KnisterGame />],
  ['Color Rows', 'games.qwixx.new_game', <QwixxGame />],
])('%s: players, new game and the rules are the last ones', (_, newGame, game) => {
  const items = buttons(game);
  expect(labels(items).slice(-4)).toEqual([...PLAYERS, newGame, 'common.how_to_play']);
  expect(icon(items, newGame)).toBe(ReplayRoundedIcon);
});

it('Dart Checker: the restart button is no question and comes before the rules', () => {
  const items = buttons(<DartsGame />);
  expect(labels(items)).toEqual([
    'games.darts.game_setup',
    'games.darts.restart',
    'common.how_to_play',
  ]);
  expect(icon(items, 'games.darts.restart')).toBe(RestartAltRoundedIcon);
});

it('Card scores: restart and new game have the icons of the other games', () => {
  const items = buttons(<CardGameHeader roundLabel="1" onNewGame={vi.fn()} onRestart={vi.fn()} />);
  expect(labels(items)).toEqual([
    'games.cards.undo',
    'games.cards.round_history',
    'games.cards.restart',
    'games.cards.new_game',
    'common.how_to_play',
  ]);
  expect(icon(items, 'games.cards.restart')).toBe(RestartAltRoundedIcon);
  expect(icon(items, 'games.cards.new_game')).toBe(ReplayRoundedIcon);
});
