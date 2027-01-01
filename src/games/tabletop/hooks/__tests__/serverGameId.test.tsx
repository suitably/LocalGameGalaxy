// @vitest-environment happy-dom
/**
 * #1329: a PCIO/TTS game of the server is keyed by the server's id; what the device stored under
 * the older name-based id is still found. Runs the real storage on an in-memory IndexedDB.
 */
import 'fake-indexeddb/auto';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveTableGame } from '../../logic/gameSource';
import { createGameSourceLoaders } from '../../logic/gameSourceLoaders';
import { validateAndSanitizeGame } from '../../logic/gameValidator';
import { replaceLegacyCopy } from '../../logic/legacyGameId';
import { parseServerGame } from '../../logic/tabletopServerApi';
import * as db from '../../logic/tabletopStorage';
import type { TabletopGameDefinition } from '../../logic/types';
import { useTableSaves, type TableSaves } from '../useTableSaves';

vi.mock('../../../../lib/companion/companionSettings', async (original) => ({
  ...(await original<object>()),
  companionConnection: () => ({ url: 'http://server', token: 'token' }),
}));
vi.mock('../../logic/tabletopServerApi', async (original) => ({
  ...(await original<object>()),
  listServerSaves: vi.fn(async (gameId: string) => ({
    saves: [{ id: `on-${gameId}`, gameId, name: gameId, savedAt: gameId === OLD_ID ? 1 : 2 }],
    permissions: { saveStates: true, saveTemplates: false },
  })),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const SERVER_ID = '0123456789abcdef';
const OLD_ID = 'my-pcio-game';
const media = (host: string, token: string) =>
  `https://${host}/tabletop/media?path=%2Fgames%2Fa.png&token=${token}`;
const RAW = JSON.stringify({
  name: 'My PCIO Game',
  widgets: { p1: { type: 'token', x: 10, y: 20, image: '/assets/a.png' } },
});
const load = (url = media('one.example', 'T1')) =>
  parseServerGame(SERVER_ID, RAW, { '/assets/a.png': url });

/** The game as versions before #1329 had it: no server id anywhere. */
const oldGame = async (url?: string): Promise<TabletopGameDefinition> => {
  const { legacyId, ...game } = await load(url);
  return { ...game, id: legacyId ?? game.id };
};

const clearAll = async () => {
  const open = await db.openTabletopDb();
  const names = [...open.objectStoreNames];
  const tx = open.transaction(names, 'readwrite');
  names.forEach((name) => tx.objectStore(name).clear());
  await new Promise((resolve) => (tx.oncomplete = resolve));
};
beforeEach(clearAll);

describe('the session of an imported server game', () => {
  it('is resumed', async () => {
    const key = db.sessionKey(null, SERVER_ID);
    const game = await load();
    await db.saveTabletopSession(key, { ...game, name: 'Moved on' });
    const table = await resolveTableGame(SERVER_ID, {
      ...createGameSourceLoaders(SERVER_ID, key),
      starterGame: async () => null,
    });
    expect(table).toMatchObject({ startedFrom: 'session', game: { name: 'Moved on' } });
  });
});

describe('named saves made under the old id', () => {
  let saves: TableSaves;
  let root: Root;
  const onLoad = vi.fn<(game: TabletopGameDefinition) => void>();
  function Host({ game }: { game: TabletopGameDefinition }) {
    const result = useTableSaves(game, 'server', onLoad, true);
    useEffect(() => {
      saves = result;
    });
    return null;
  }
  const show = async (game: TabletopGameDefinition) => {
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(<Host game={game} />));
    await vi.waitFor(async () => {
      await act(() => new Promise((resolve) => setTimeout(resolve, 5)));
      expect(saves.localSaves).not.toEqual([]);
    });
  };
  beforeEach(() => {
    const assetMap = { '/assets/a.png': media('two.example', 'T2') };
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ assetMap })));
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  });
  const names = () => saves.localSaves.map((s) => s.name);

  it('are listed with the new ones, load, and keep the table on the server id', async () => {
    await db.putNamedSave({ id: 's1', gameId: OLD_ID, name: 'Old', game: await oldGame() });
    await db.putNamedSave({ id: 's2', gameId: 'other', name: 'Other', game: await oldGame() });
    await show(await load());
    expect(names()).toEqual(['Old']);
    expect(saves.serverSaves.map((s) => s.gameId)).toEqual([SERVER_ID, OLD_ID]);
    expect(saves.permissions.saveStates).toBe(true);

    await act(async () => void (await saves.save('local', 'New')));
    expect(names().sort()).toEqual(['New', 'Old']);

    await act(async () => void (await saves.load('local', 's1')));
    const loaded = onLoad.mock.calls[0][0];
    expect(loaded.id).toBe(SERVER_ID);
    // so the old saves are still listed on the loaded table
    expect(loaded.legacyId).toBe(OLD_ID);
    // and its images come from the server's address of today
    expect(JSON.stringify(loaded.widgets)).toContain(media('two.example', 'T2'));
  });

  it('are not mixed into a game that never had an old id', async () => {
    await db.putNamedSave({ id: 's1', gameId: OLD_ID, name: 'Old', game: await oldGame() });
    const native = validateAndSanitizeGame({ id: SERVER_ID, name: 'My PCIO Game' });
    await db.putNamedSave({ id: 's2', gameId: SERVER_ID, name: 'Own', game: native });
    await show(native);
    expect(names()).toEqual(['Own']);
    expect(saves.serverSaves.map((s) => s.gameId)).toEqual([SERVER_ID]);
  });
});

describe('the offline copy under the old id', () => {
  const ids = async () => (await db.listTabletopGames()).map((g) => g.id).sort();
  const play = async () => {
    // another tunnel address and token than when the old copy was made
    const game = await load(media('two.example', 'T2'));
    await db.saveTabletopGame(game);
    await replaceLegacyCopy(game);
  };

  it('is replaced by the copy under the server id', async () => {
    await db.saveTabletopGame(await oldGame());
    await play();
    expect(await ids()).toEqual([SERVER_ID]);
    const stored = await db.getTabletopGame(SERVER_ID);
    expect(validateAndSanitizeGame(stored!).legacyId).toBe(OLD_ID);
  });

  it('stays when the player changed it', async () => {
    await db.saveTabletopGame({ ...(await oldGame()), ruleText: 'House rules' });
    await play();
    expect(await ids()).toEqual([SERVER_ID, OLD_ID]);
  });

  it.each(['local', 'room:R1'])('stays while it has a running table (%s)', async (prefix) => {
    const old = await oldGame();
    await db.saveTabletopGame(old);
    await db.saveTabletopSession(`${prefix}:${OLD_ID}`, old);
    await play();
    expect(await ids()).toEqual([SERVER_ID, OLD_ID]);
  });

  it('stays while it has a default template', async () => {
    const old = await oldGame();
    await db.saveTabletopGame(old);
    await db.putLocalTemplate(old);
    await play();
    expect(await ids()).toEqual([SERVER_ID, OLD_ID]);
    expect(await db.getLocalTemplate(OLD_ID)).not.toBeNull();
  });
});
