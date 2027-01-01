// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@mui/material/styles';
import { appTheme } from '../../lib/theme';
import { INITIAL_QWIXX_ROOM, type QwixxRoomState } from './logic/qwixxRoom';
import { QwixxRoomGame } from './QwixxRoomGame';

const shown = vi.hoisted(() => ({ state: null as unknown }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, o?: { count?: number }) =>
      o?.count === undefined ? key : `${key}:${o.count}`,
    i18n: { language: 'en' },
  }),
}));
vi.mock('../../lib/i18n', () => ({ default: { t: (key: string) => key } }));
vi.mock('../../context/titleContextCore', () => ({ usePageTitle: () => {} }));
vi.mock('./components/QwixxRoomPlayer', () => ({ QwixxRoomPlayer: () => null }));
vi.mock('./components/QwixxDiceRoller', () => ({ QwixxDiceRoller: () => null }));
vi.mock('../../modules/party', async () => ({
  PartyRoomScoreboard: (
    await vi.importActual<typeof import('../../modules/party/components/PartyRoomScoreboard')>(
      '../../modules/party/components/PartyRoomScoreboard',
    )
  ).PartyRoomScoreboard,
  usePartyRoomGame: () => ({
    room: { myId: 'Anna', isHost: true, players: [] },
    state: shown.state,
    dispatch: () => {},
    synced: true,
    actingFor: null,
  }),
  RoomMarkers: () => null,
  PartyHelpNotice: () => null,
  SkipAwayPlayers: () => null,
  PartyDicePicker: () => 'dice-picker',
  loadOwnDice: () => false,
}));

const room = (totals: Record<string, number>, isGameOver = true): QwixxRoomState => ({
  ...INITIAL_QWIXX_ROOM,
  hostId: 'Anna',
  gameId: 'g',
  isGameOver,
  players: Object.keys(totals).map((name) => ({ id: name, name })),
  boards: Object.fromEntries(
    Object.entries(totals).map(([name, total]) => [name, { total, misses: 4, locked: [] }]),
  ),
});

describe('QwixxRoomGame', () => {
  let root: Root;
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    root = createRoot(document.body.appendChild(document.createElement('div')));
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });
  const show = (state: QwixxRoomState) => {
    shown.state = state;
    act(() =>
      root.render(
        <ThemeProvider theme={appTheme}>
          <QwixxRoomGame roomId="R" />
        </ThemeProvider>,
      ),
    );
    return document.body.textContent;
  };

  it('ranks the players once the game is over, a tie shares the place (#2447)', () => {
    const totals = { Anna: 40, Ben: 71, Cleo: 71 };
    expect(show(room(totals, false))).toContain('Ben · 71');
    const over = show(room(totals));
    expect(over).toMatch(/room_game_over1\. Ben711\. Cleo713\. Anna40games\.qwixx\.new_game/);
    expect(over).not.toContain('Ben · 71');
  });

  it('shows a single player the total only', () => {
    expect(show(room({ Anna: -20 }))).toContain('room_game_overcommon.points:-20');
  });
});
