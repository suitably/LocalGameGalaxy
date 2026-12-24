// @vitest-environment happy-dom
/** Inviting several players one after another from one open share dialog (#1302). */
import { act, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { takeSeat } from '../../../modules/player-management';
import { useSessionSharing } from '../../../modules/sharing';
import { LocalGameEngine } from '../logic/engine';
import { guessArtPublisher } from '../logic/guessArtMailbox';
import { resetMemoryDb } from '../logic/memoryDb.testUtils';
import type { GameSnapshot, GuessArtGameRecord } from '../logic/types';
import { useGuessArtShareDialog } from './useGuessArtShareDialog';

vi.mock('../logic/db', () => import('../logic/memoryDb.testUtils'));
vi.mock('../logic/guessArtMailbox', () => ({
  guessArtPublisher: { request: vi.fn(), watch: () => () => {} },
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const noop = () => {};
let dialog: ReturnType<typeof useGuessArtShareDialog>;
let sharing: { markPlayerRemote: (id: string) => Promise<void> };
/** What the lobby does after it imported a state: it lists the games again. */
let listGames: () => Promise<void>;

function Host() {
  const [games, setGames] = useState<GuessArtGameRecord[]>([]);
  const list = async () => setGames(await LocalGameEngine.listGames());
  const share = useGuessArtShareDialog('en', games, noop, list);
  const game = share.shareDialogGame;
  const session = useSessionSharing<
    GuessArtGameRecord,
    GameSnapshot,
    GuessArtGameRecord['players'][0]
  >({
    game,
    basePath: '/games/guessart',
    buildSnapshot: (players) => ({ game: { ...game!, players }, round: share.shareDialogRound }),
    onPlayerChanged: share.handlePlayersChanged,
    updateGameDetails: LocalGameEngine.updateGameDetails.bind(LocalGameEngine),
    publishSync: (gameId) => guessArtPublisher.request(gameId),
  });
  useEffect(() => {
    dialog = share;
    sharing = session;
    listGames = list;
  });
  return null;
}

let unmount = noop;
beforeEach(async () => {
  resetMemoryDb();
  vi.mocked(guessArtPublisher.request).mockClear();
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Host />));
  unmount = () => act(() => root.unmount());
});
afterEach(() => unmount());

const invite = (id: string) => act(async () => sharing.markPlayerRemote(id));
const stored = async (id: string) => (await LocalGameEngine.getGameSnapshot(id)).game.players;

/** Ben's phone took his seat; its state reaches the host. */
async function benJoins(gameId: string) {
  const snap = await LocalGameEngine.getGameSnapshot(gameId);
  const players = takeSeat(
    snap.game.players,
    snap.game.players[1].id,
    'bens-phone',
    new Date(Date.now() + 1000).toISOString(),
    { remote: true, channels: { ntfyTopic: 'ben-topic' } },
  );
  return LocalGameEngine.importSnapshot({ ...snap, game: { ...snap.game, players } });
}

async function openDialogAndInviteBen() {
  const game = await LocalGameEngine.createGame({ players: ['Anna', 'Ben', 'Cara'] });
  await act(async () => dialog.handleOpenShareLinks(game));
  await invite(game.players[1].id);
  return game;
}

it('keeps the seat of a player who joined while the dialog was open', async () => {
  const game = await openDialogAndInviteBen();
  expect((await benJoins(game.id)).joined?.map((p) => p.name)).toEqual(['Ben']);

  await invite(game.players[2].id);

  const [, ben, cara] = await stored(game.id);
  expect(ben.seat?.deviceId).toBe('bens-phone');
  expect(ben.ntfyTopic).toBe('ben-topic');
  expect(cara.seat?.deviceId).toBeNull();
  // Opening the dialog and each invitation; what is sent is the game as stored.
  expect(vi.mocked(guessArtPublisher.request).mock.calls).toEqual([
    [game.id],
    [game.id],
    [game.id],
  ]);
});

it('shows a player who joined while the dialog was open', async () => {
  const game = await openDialogAndInviteBen();
  await benJoins(game.id);
  await act(async () => listGames());
  expect(dialog.shareDialogGame?.players[1].seat?.deviceId).toBe('bens-phone');
});

it('showing the code of a joined player again leaves them their seat', async () => {
  const game = await openDialogAndInviteBen();
  await benJoins(game.id);
  await act(async () => listGames());
  await invite(game.players[1].id);
  expect((await stored(game.id))[1].seat?.deviceId).toBe('bens-phone');
});
