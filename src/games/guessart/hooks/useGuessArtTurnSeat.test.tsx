// @vitest-environment happy-dom
/** The device that created a game keeps the way to give turns away and take them back (#2463). */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MenuItem } from '../../../context/headerLayoutContextCore';
import { inviteSeat, joinSeatFromLink } from '../../../modules/player-management';
import { LocalGameEngine } from '../logic/engine';
import { playerAssignment } from '../logic/playerAssignment';
import type { GuessArtGameRecord, PlayerIdentity } from '../logic/types';
import { useGuessArtGame } from './useGuessArtGame';
import { useGuessArtHeader } from './useGuessArtHeader';
import { useGuessArtTurnSeat } from './useGuessArtTurnSeat';

const device = vi.hoisted(() => ({ id: 'creator' }));
const header = vi.hoisted(() => ({
  items: [] as unknown[],
  setMenuItems: (items: unknown[]) => void (header.items = items),
  setHomeAction: () => {},
  setCustomHeaderActions: () => {},
}));
const i18n = vi.hoisted(() => ({
  t: (key: string, values?: { name?: string }) => (values?.name ? `${key} ${values.name}` : key),
  i18n: { language: 'en' },
}));
vi.mock('../logic/db', () => import('../logic/memoryDb.testUtils'));
vi.mock('../../../lib/deviceIdentity', () => ({ getDeviceId: () => device.id }));
vi.mock('../../../context/headerLayoutContextCore', () => ({ useHeaderLayout: () => header }));
vi.mock('./useGuessArtHeaderTitle', async () => {
  const { getTurnPlayers } = await import('../logic/turnUtils');
  return {
    useGuessArtHeaderTitle: (...[game, round]: Parameters<typeof getTurnPlayers>) => {
      const { drawer, guesser } = getTurnPlayers(game, round);
      const status = (round as { status?: string } | null)?.status;
      return { currentTurnName: (status === 'guessing' ? guesser : drawer)?.name };
    },
  };
});
vi.mock('../logic/guessArtMailbox', () => ({
  guessArtMailbox: { subscribe: () => () => {}, publish: async () => true, onSent: () => {} },
  guessArtPublisher: { request: vi.fn(), watch: () => () => {}, received: () => {} },
}));
vi.mock('react-i18next', async (original) => ({
  ...(await original<object>()),
  useTranslation: () => i18n,
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const SCENE = JSON.stringify({ elements: [{ id: 'e1' }], appState: {}, files: {} });
let root: Root | null = null;
let game: GuessArtGameRecord;
let seat: ReturnType<typeof useGuessArtTurnSeat>;

const labels = () => (header.items as MenuItem[]).map((item) => item.label);
/** Not awaited: what reloads the game ends with the next render, which comes after `act`. */
const tap = (label: string) =>
  act(async () => void (header.items as MenuItem[]).find((item) => item.label === label)!.action());
const changeSeats = (players: (stored: PlayerIdentity[]) => PlayerIdentity[]) =>
  LocalGameEngine.updateGameDetails(game.id, { players });
const stored = async () => (await LocalGameEngine.getGameSnapshot(game.id)).game;
/** What the menu entry of older app versions did with the first player's turn. */
const giveFirstPlayerAway = () => changeSeats((players) => inviteSeat(players, players[0].id));
/** Ben opens his link on his own phone. */
async function benJoins() {
  await changeSeats((players) => inviteSeat(players, players[1].id));
  device.id = 'bens-phone';
  await changeSeats((players) => joinSeatFromLink(players, players[1].id) ?? players);
  device.id = 'creator';
}
async function drawAsAnna() {
  await LocalGameEngine.selectWord(game.id, { word: 'Dog', languageCode: 'en' });
  await LocalGameEngine.submitDrawing(game.id, SCENE);
}

async function openGame() {
  const noop = () => {};
  const Game = ({ open }: { open: ReturnType<typeof useGuessArtGame> }) => {
    const turnSeat = useGuessArtTurnSeat(open.game, open.round, open.refresh);
    seat = turnSeat;
    useGuessArtHeader({
      ...turnSeat,
      game: open.game!,
      round: open.round,
      onToggleLocalRemote: turnSeat.handleToggleLocalRemote,
      onExit: noop,
      onOpenHistory: noop,
      onEditGame: noop,
      onOpenRules: noop,
      onOpenShareLinks: noop,
    });
    return null;
  };
  const Screen = () => {
    const open = useGuessArtGame(game.id, 'en');
    return open.game && <Game open={open} />;
  };
  root = createRoot(document.createElement('div'));
  await act(async () => root!.render(<Screen />));
  await vi.waitFor(() => expect(labels()).toContain('guessart.editGame'));
}

beforeEach(async () => {
  device.id = 'creator';
  header.items = [];
  game = await LocalGameEngine.createGame({ players: ['Anna', 'Ben'], language: 'en' });
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
});

it("does not offer to give the first player's turn away", async () => {
  await openGame();
  expect(labels()).not.toContain('common.playsOnOwnPhone Anna');
  expect(labels()).toContain('guessart.shareGameLink');
  await act(async () => void seat.handleToggleLocalRemote());
  expect(playerAssignment.isLocal(await stored(), game.players[0].id)).toBe(true);
});

it("gives another player's turn away and takes it back for one turn", async () => {
  await drawAsAnna();
  await openGame();
  await tap('common.playsOnOwnPhone Ben');
  await vi.waitFor(() => expect(labels()).toContain('common.playHereAs Ben'));
  await tap('common.playHereAs Ben');
  await vi.waitFor(() => expect(seat.isTemporaryTurn).toBe(true));
  expect(labels()).toContain('common.playsOnOwnPhone Ben');
});

it.each([
  ['Ben plays on this device', async () => {}],
  ['Ben joined with his phone', benJoins],
])('a stuck game has a way back: %s', async (_, prepare) => {
  await prepare();
  await giveFirstPlayerAway();
  await openGame();
  expect(labels()).toContain('guessart.shareGameLink');
  await tap('common.playHereAs Anna');
  await vi.waitFor(() => expect(seat.isCurrentTurnLocal).toBe(true));
  // For good, not for one turn.
  expect(seat.isTemporaryTurn).toBe(false);
  expect((await stored()).players[0].seat?.deviceId).toBe('creator');
});

it("the way back of a stuck game is not on a joined player's phone", async () => {
  await benJoins();
  await giveFirstPlayerAway();
  device.id = 'bens-phone';
  await openGame();
  expect(labels()).not.toContain('common.playHereAs Anna');
  expect(labels()).not.toContain('guessart.shareGameLink');
});
