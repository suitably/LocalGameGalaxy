/** Players joining while the host shares or renames, on the stored story (#1302). */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { inviteSeat, takeSeat } from '../../../modules/player-management';
import { useSessionSharing } from '../../../modules/sharing';
import type { StoryGameRecord, StoryGameSnapshot, StoryPlayer } from '../types';
import { LocalStoryEngine } from './engine';

const rows = vi.hoisted(() => new Map<string, unknown>());
vi.mock('./db', () => ({
  STORE_GAMES: 'games',
  STORE_ENTRIES: 'entries',
  getByKey: async (_store: string, id: string) => rows.get(id) ?? null,
  getAll: async () => [],
  putItem: async (_store: string, row: { id: string }) => void rows.set(row.id, row),
  updateItem: async (_store: string, id: string, change: (row: unknown) => unknown) => {
    const next = change(rows.get(id) ?? null);
    rows.set(id, next);
    return next;
  },
}));

let game: StoryGameRecord;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.stubGlobal('IDBKeyRange', { only: (value: unknown) => value });
  vi.stubGlobal('window', { location: { origin: 'https://localhost', pathname: '/' } });
  rows.clear();
  const created = await LocalStoryEngine.createGame({ players: ['Anna', 'Ben', 'Cara'] });
  game = { ...created, players: inviteSeat(created.players, created.players[1].id) };
  rows.set(game.id, game);
  vi.setSystemTime(Date.now() + 1000); // seats are compared by time
});
afterEach(() => vi.useRealTimers());

const stored = async () => (await LocalStoryEngine.getGameSnapshot(game.id)).game.players;
const benJoined = (): StoryGameSnapshot => ({
  game: {
    ...game,
    players: takeSeat(game.players, game.players[1].id, 'bens-phone', new Date().toISOString(), {
      remote: true,
      channels: { ntfyTopic: 'ben-topic' },
    }),
  },
  entries: [],
});

/** Invites from a share dialog that still shows `game` as it was before Ben joined. */
async function inviteFromOldCopy(playerId: string) {
  let invite: (id: string) => Promise<void> = async () => {};
  const Probe = () => {
    const sharing = useSessionSharing<StoryGameRecord, StoryGameSnapshot, StoryPlayer>({
      game,
      basePath: '/games/storyteller',
      buildSnapshot: (players) => ({ game: { ...game, players }, entries: [] }),
      updateGameDetails: LocalStoryEngine.updateGameDetails.bind(LocalStoryEngine),
      publishSync: () => undefined,
    });
    invite = sharing.markPlayerRemote;
    return null;
  };
  renderToStaticMarkup(<Probe />);
  await invite(playerId);
}

it('inviting the next player keeps the seat of the one who just joined', async () => {
  await LocalStoryEngine.importSnapshot(benJoined());
  await inviteFromOldCopy(game.players[2].id);
  const [, ben, cara] = await stored();
  expect(ben).toMatchObject({ ntfyTopic: 'ben-topic', seat: { deviceId: 'bens-phone' } });
  expect(cara.seat?.deviceId).toBeNull();
});

it('an invitation and a join at the same moment both count', async () => {
  await Promise.all([
    LocalStoryEngine.importSnapshot(benJoined()),
    inviteFromOldCopy(game.players[2].id),
  ]);
  const [, ben, cara] = await stored();
  expect(ben.seat?.deviceId).toBe('bens-phone');
  expect(cara.seat?.deviceId).toBeNull();
});

it('renaming a player at the moment another joins keeps both', async () => {
  await Promise.all([
    LocalStoryEngine.importSnapshot(benJoined()),
    LocalStoryEngine.updateGameDetails(game.id, {
      players: [{ id: game.players[2].id, name: 'Clara' }],
    }),
  ]);
  const [, ben, cara] = await stored();
  expect(ben.seat?.deviceId).toBe('bens-phone');
  expect(cara.name).toBe('Clara');
});

it("keeps a rename made while the newer state of the joined player's phone arrives", async () => {
  const joined = benJoined();
  joined.game.updatedAt = new Date().toISOString(); // Ben's phone saved its join
  vi.setSystemTime(Date.now() + 1000);
  await Promise.all([
    LocalStoryEngine.updateGameDetails(game.id, {
      players: [{ id: game.players[2].id, name: 'Clara' }],
    }),
    LocalStoryEngine.importSnapshot(joined),
  ]);
  const [, ben, cara] = await stored();
  expect(ben.seat?.deviceId).toBe('bens-phone');
  expect(cara.name).toBe('Clara');
});
