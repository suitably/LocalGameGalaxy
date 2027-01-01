// @vitest-environment happy-dom
/**
 * Actions that are no move, done right after the app was opened (#1400): Anna drew on her tablet,
 * her phone still has the game without the drawing and must not put that copy over it.
 */
import { act, useEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fakeBroker } from '../../../modules/sync/testing/fakeMqttBroker';
import { TestPhones, until, untilAllSent } from '../../../modules/sync/testing/testPhones';
import type { GameSnapshot } from '../logic/types';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('../../../hooks/useBreakpoint', () => ({
  useIsPhone: () => true,
  useIsDesktop: () => false,
}));
vi.mock('../../../lib/i18n', () => ({ default: { t: (key: string) => key, language: 'en' } }));

const loadApp = async () => ({
  ...(await import('./useGuessArtGame')),
  ...(await import('./useGuessArtLobby')),
  ...(await import('./useGuessArtShareDialog')),
  ...(await import('./useGuessArtTurnSeat')),
  ...(await import('../components/SharePlayerLinksDialog')),
  ...(await import('../logic/engine')),
  ...(await import('../logic/guessArtMailbox')),
  ...(await import('../../../modules/player-management')),
  ...(await import('../../../modules/sync/roomKeys')),
});
type App = Awaited<ReturnType<typeof loadApp>>;

const KEY = 'A'.repeat(43);
const SCENE = JSON.stringify({ elements: [{ id: 'e1' }], appState: {}, files: {} });
let phones: TestPhones;
let root: Root | null = null;
let gameId: string;
/** Messages on the broker before the tested action. */
let before: number;
let ui: {
  lobby: ReturnType<App['useGuessArtLobby']>;
  open: ReturnType<App['useGuessArtGame']>;
  seat: ReturnType<App['useGuessArtTurnSeat']>;
  share: ReturnType<App['useGuessArtShareDialog']>;
  tapGame: () => void;
};

const untilSent = () => until(() => fakeBroker.published.length > before);
/** Not awaited: what reloads a list ends with the next render, which comes after `act`. */
const tap = (action: () => Promise<void>) => act(async () => void action());

/** List, game and share dialog wired as in `GuessArtGame.tsx`; does not wait for the kept state. */
async function openPhone() {
  const app = await phones.open('phone', loadApp);
  const Screens = () => {
    const [openId, setOpenId] = useState<string | null>(null);
    const lobby = app.useGuessArtLobby();
    const open = app.useGuessArtGame(openId, 'en');
    const seat = app.useGuessArtTurnSeat(open.game, open.round, open.refresh);
    const share = app.useGuessArtShareDialog(
      'en',
      [open.game, ...lobby.activeGames],
      seat.triggerLocalUpdate,
      lobby.loadActiveGames,
    );
    useEffect(() => {
      ui = { lobby, open, seat, share, tapGame: () => setOpenId(gameId) };
    });
    return (
      <app.SharePlayerLinksDialog
        open={share.shareDialogOpen}
        onClose={share.handleCloseShare}
        game={share.shareDialogGame}
        round={share.shareDialogRound}
        onPlayerChanged={share.handlePlayersChanged}
      />
    );
  };
  root = createRoot(document.createElement('div'));
  await act(async () => root!.render(<Screens />));
  return app;
}

/** Opens the share dialog from the list at once. */
async function openShareDialog() {
  const { LocalGameEngine } = await openPhone();
  const { game } = await LocalGameEngine.getGameSnapshot(gameId);
  await act(async () => ui.share.handleOpenShareLinks(game));
}

/** Opens the game at once; the drawing has not arrived yet. */
async function openOldCopy() {
  await openPhone();
  await act(async () => ui.tapGame());
  for (let i = 0; !ui.open.game && i < 40; i++) await act(async () => Promise.resolve());
  expect(ui.open.round?.status).toBe('selecting');
}

function closeApp() {
  act(() => root?.unmount());
  root = null;
  phones.close();
}

/** What a phone that opens the game now gets from the broker. */
async function keptState(key = KEY): Promise<GameSnapshot> {
  closeApp();
  const { guessArtMailbox, setRoomKey } = await phones.open('looker', loadApp);
  setRoomKey(gameId, key, 'local');
  return new Promise((done) => guessArtMailbox.subscribe(gameId, (snapshot) => done(snapshot)));
}

/** In a new game a player joins on the tablet and draws there; the phone keeps its older copy. */
async function drawOnTablet(playerIndex: number, playBefore?: (phone: App) => Promise<unknown>) {
  const phone = await phones.open('phone', loadApp);
  const { id, players } = await phone.LocalGameEngine.createGame({
    players: ['Anna', 'Ben', 'Cleo'],
    language: 'en',
  });
  gameId = id;
  phone.setRoomKey(gameId, KEY, 'local');
  await playBefore?.(phone);
  const created = await phone.LocalGameEngine.getGameSnapshot(gameId);

  const tablet = await phones.open('tablet', loadApp);
  tablet.setRoomKey(gameId, KEY, 'local');
  await tablet.LocalGameEngine.importSnapshot(created);
  await tablet.LocalGameEngine.updateGameDetails(gameId, {
    players: (stored) => tablet.joinSeatFromLink(stored, players[playerIndex].id) ?? stored,
  });
  await tablet.LocalGameEngine.selectWord(gameId, { word: 'Dog', languageCode: 'en' });
  const drawn = await tablet.LocalGameEngine.submitDrawing(gameId, SCENE);
  await tablet.guessArtMailbox.publish(gameId, drawn);
  before = fakeBroker.published.length;
}

beforeEach(async () => {
  phones = new TestPhones();
  await drawOnTablet(0);
});
afterEach(() => {
  closeApp();
  fakeBroker.live = false;
});

it('opening the share dialog in the list keeps the drawing', async () => {
  await openShareDialog();
  await untilSent();
  expect((await keptState()).round?.status).toBe('guessing');
}, 15_000);

it('inviting a player from the list keeps the drawing', async () => {
  await openShareDialog();
  const codes = () => document.querySelectorAll<HTMLElement>('[role="dialog"] [aria-expanded]');
  await until(() => codes().length > 0);
  await act(async () => [...codes()].at(-1)!.click()); // Cleo's QR code
  await untilSent();
  const { game, round } = await keptState();
  expect(round?.status).toBe('guessing');
  expect(game.players[2].seat).toMatchObject({ deviceId: null });
}, 15_000);

it('the code of a game nobody shared yet works, also when the dialog is closed at once', async () => {
  const { ensureRoomKey, LocalGameEngine } = await phones.open('phone', loadApp);
  gameId = (await LocalGameEngine.createGame({ players: ['Anna', 'Dora'], language: 'en' })).id;
  ensureRoomKey(gameId, 'local'); // as the lobby does
  await openShareDialog();
  await act(async () => ui.share.handleCloseShare());
  await untilSent();
  const { getRoomKey } = await import('../../../modules/sync/roomKeys');
  const { game } = await keptState(getRoomKey(gameId)!);
  expect(game.players.map((p) => p.name)).toEqual(['Anna', 'Dora']);
}, 15_000);

it('handing the turn over keeps the drawing', async () => {
  // Ben's turn: the first player's is not handed over (#2463).
  await drawOnTablet(1, async ({ LocalGameEngine }) => {
    await LocalGameEngine.selectWord(gameId, { word: 'Cat', languageCode: 'en' });
    await LocalGameEngine.submitDrawing(gameId, SCENE);
    await LocalGameEngine.submitGuess(gameId, 'cat');
  });
  await openOldCopy();
  await tap(() => ui.seat.handleToggleLocalRemote());
  await untilSent();
  const { game, round } = await keptState();
  expect(round).toMatchObject({ roundNumber: 2, status: 'guessing' });
  expect(game.players[1].seat?.deviceId).toBeNull();
}, 15_000);

it('new names reach the others and keep the drawing', async () => {
  await openOldCopy();
  const ben = { id: ui.open.game!.players[1].id, name: 'Benny' };
  await tap(() => ui.open.updateGameDetails({ name: 'Sunday game', players: [ben] }));
  await untilSent();
  expect(ui.open.game?.players[1].name).toBe('Benny');
  expect(ui.open.round?.status).toBe('guessing');
  const { game, round } = await keptState();
  expect(round?.status).toBe('guessing');
  expect(game.name).toBe('Sunday game');
  expect(game.players.map((p) => p.name)).toEqual(['Anna', 'Benny', 'Cleo']);
}, 15_000);

it('a name changed in the list reaches the others once the game is opened', async () => {
  const { guessArtMailbox, LocalGameEngine } = await openPhone();
  await tap(() => ui.lobby.updateGameDetails(gameId, { name: 'Sunday game' }, 'en'));
  await until(() => fakeBroker.isSubscribed(`lgg/ga/${gameId}`)); // the list reads the kept state
  await untilAllSent(guessArtMailbox, () => LocalGameEngine.updateGameDetails(gameId, {}));
  expect(fakeBroker.published.length).toBe(before);
  await act(async () => ui.tapGame());
  await untilSent();
  const { game, round } = await keptState();
  expect(round?.status).toBe('guessing');
  expect(game.name).toBe('Sunday game');
}, 15_000);
