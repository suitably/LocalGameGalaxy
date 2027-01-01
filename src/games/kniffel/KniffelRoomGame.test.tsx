// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@mui/material/styles';
import { appTheme } from '../../lib/theme';
import { createEmptyScores } from './logic/kniffelReducer';
import {
  INITIAL_KNIFFEL_ROOM,
  kniffelRoomReducer,
  type KniffelRoomState,
} from './logic/kniffelRoom';
import type { KniffelScores } from './logic/types';
import { KniffelRoomGame } from './KniffelRoomGame';

const shown = vi.hoisted(() => ({ state: null as unknown, isHost: true, dispatch: vi.fn() }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
vi.mock('../../lib/i18n', () => ({ default: { t: (key: string) => key } }));
vi.mock('../../context/titleContextCore', () => ({ usePageTitle: () => {} }));
vi.mock('../../modules/party', async () => ({
  PartyRoomScoreboard: (
    await vi.importActual<typeof import('../../modules/party/components/PartyRoomScoreboard')>(
      '../../modules/party/components/PartyRoomScoreboard',
    )
  ).PartyRoomScoreboard,
  usePartyRoomGame: () => ({
    room: { myId: 'Anna', isHost: shown.isHost, players: [] },
    state: shown.state,
    dispatch: shown.dispatch,
    dispatchFor: (_id: string, action: unknown) => shown.dispatch(action),
    helpable: [],
    synced: true,
    canAct: false,
    actingFor: null,
  }),
  RoomMarkers: () => null,
  PartyHelpNotice: () => null,
  SkipAwayPlayers: () => null,
  PartyDicePicker: () => 'dice-picker',
  loadOwnDice: () => false,
}));

/** A finished sheet with this total (all in Chance). */
const sheet = (total: number) =>
  Object.fromEntries(
    Object.keys(createEmptyScores()).map((k) => [k, k === 'chance' ? total : 0]),
  ) as unknown as KniffelScores;
const room = (isGameOver: boolean): KniffelRoomState => ({
  ...INITIAL_KNIFFEL_ROOM,
  hostId: 'Anna',
  isGameOver,
  players: Object.entries({ Anna: 23, Ben: 29, Cleo: 16 }).map(([name, total]) => ({
    id: name,
    name,
    scores: sheet(total),
  })),
});

describe('KniffelRoomGame', () => {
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
  const show = (state: KniffelRoomState, isHost = true) => {
    Object.assign(shown, { state, isHost });
    act(() =>
      root.render(
        <ThemeProvider theme={appTheme}>
          <KniffelRoomGame roomId="R" />
        </ThemeProvider>,
      ),
    );
  };
  const text = () => document.body.textContent;

  it('names the winner and marks no turn once the game is over (#2447)', () => {
    show(room(false));
    expect(text()).toContain('Ben · 29');
    expect(document.querySelectorAll('[aria-current="true"]')).toHaveLength(1);
    show(room(true));
    expect(text()).toMatch(/game_over1\. Ben292\. Anna233\. Cleo16/);
    expect(text()).not.toContain('Ben · 29');
    expect(document.querySelectorAll('[aria-current="true"]')).toHaveLength(0);
  });

  it('lets only the host choose the dice', () => {
    show(room(false));
    expect(text()).toContain('dice-picker');
    show(room(false), false);
    expect(text()).not.toContain('dice-picker');
  });

  it('with own dice shows no dice and lets the last player take the entry back (#2615)', () => {
    const withBonus = (playerIndex: number) => {
      const before = { ...room(false), ownDice: true, tableNo: 4, activePlayerIndex: playerIndex };
      before.players[playerIndex].scores.kniffel = 50;
      return kniffelRoomReducer(before, { type: 'SCORE', category: 'kniffel_bonus', score: 50 });
    };
    show(withBonus(0), false);
    expect(document.querySelector('[data-room-target="kniffel.roll"]')).toBeNull();
    const undo = [...document.querySelectorAll('button')].find(
      (b) => b.textContent === 'games.kniffel.undo_tooltip',
    );
    act(() => undo?.click());
    expect(shown.dispatch).toHaveBeenCalledWith({ type: 'UNDO', tableNo: 5 });
    show(withBonus(1), false);
    expect(text()).not.toContain('undo_tooltip');
  });

  it('offers the next game to the host only', () => {
    show(room(true));
    expect(text()).toContain('games.kniffel.play_again');
    show(room(true), false);
    expect(text()).not.toContain('games.kniffel.play_again');
  });
});
