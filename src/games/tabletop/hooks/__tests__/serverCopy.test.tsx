// @vitest-environment happy-dom
/**
 * #1348: a server game played from the game manager stays a server game, although it is loaded
 * from its offline copy. Runs the real storage on an in-memory IndexedDB; the server is a stub.
 */
import 'fake-indexeddb/auto';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TemplateActions } from '../../components/saves/TemplateActions';
import { resolveTableGame, type TableOrigin } from '../../logic/gameSource';
import { createGameSourceLoaders } from '../../logic/gameSourceLoaders';
import { validateAndSanitizeGame } from '../../logic/gameValidator';
import { saveTemplateOnServer, storeWorkshopGameOnServer } from '../../logic/tabletopServerApi';
import * as db from '../../logic/tabletopStorage';
import { useGameManager } from '../useGameManager';
import { useTableSaves, type TableSaves } from '../useTableSaves';
import { useWorkshopImport } from '../useWorkshopImport';

const SERVER_ID = '0123456789abcdef';
const table = (name: string, id = SERVER_ID) => validateAndSanitizeGame({ id, name });

const server = vi.hoisted(() => ({
  games: [] as { id: string }[],
  serverConnected: true,
  reload: () => Promise.resolve(),
  loadGameFromServer: vi.fn(),
  saveTemplates: true,
}));
vi.mock('../useTabletopGames', () => ({ useTabletopGames: () => ({ ...server }) }));
vi.mock('../../../../lib/companion/companionSettings', async (original) => ({
  ...(await original<object>()),
  companionConnection: () => ({ url: 'http://server', token: 'token' }),
}));
vi.mock('../../logic/tabletopServerApi', async (original) => ({
  ...(await original<object>()),
  listServerSaves: async () => ({
    saves: [],
    permissions: { saveStates: true, saveTemplates: server.saveTemplates },
  }),
  saveTemplateOnServer: vi.fn(async () => ({ missingImages: [] })),
  deleteGameOnServer: async () => ({ success: true }),
  storeWorkshopGameOnServer: vi.fn(),
}));
vi.mock('../../logic/steamWorkshopApi', async (original) => ({
  ...(await original<object>()),
  fetchWorkshopDetails: async () => ({ id: '2912345678', title: 'Workshop game' }),
  downloadWorkshopMod: async () => ({ SaveName: 'Workshop game', ObjectStates: [] }),
}));
vi.mock('react-i18next', async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({ t: (key: string) => key.split('.').pop() }),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let manager: ReturnType<typeof useGameManager>;
let saves: TableSaves;
let workshop: ReturnType<typeof useWorkshopImport>;
let root: Root;
let container: HTMLElement;

function Manager() {
  const result = useGameManager(true);
  useEffect(() => {
    manager = result;
  });
  return null;
}
function Workshop() {
  const result = useWorkshopImport();
  useEffect(() => {
    workshop = result;
  });
  return null;
}
function Dialog({ origin, name }: { origin: TableOrigin | null; name: string }) {
  const result = useTableSaves(table(name), origin, () => undefined, true);
  useEffect(() => {
    saves = result;
  });
  return <TemplateActions saves={result} onPick={() => undefined} />;
}

/** What a new table of the game starts with. */
const open = (id = SERVER_ID) =>
  resolveTableGame(id, {
    ...createGameSourceLoaders(id, null),
    starterGame: async () => null,
    serverGame: () => server.loadGameFromServer(id),
  });
const showManager = () => act(async () => root.render(<Manager />));
const buttons = () => [...container.querySelectorAll('button')].map((b) => b.textContent);
const showDialog = async (expected: string[]) => {
  const origin = (await open())?.origin ?? null;
  await act(async () => root.render(<Dialog origin={origin} name="Table now" />));
  await vi.waitFor(async () => {
    await act(() => new Promise((resolve) => setTimeout(resolve, 5)));
    expect(buttons()).toEqual(expected);
  });
};
/** A record as versions before #1348 wrote it: nothing says that it is a copy. */
const putOldRecord = async (id: string) => {
  const tx = (await db.openTabletopDb()).transaction('custom_games', 'readwrite');
  tx.objectStore('custom_games').put(table('Old copy', id));
  await new Promise((resolve) => (tx.oncomplete = resolve));
};

beforeEach(async () => {
  const opened = await db.openTabletopDb();
  const names = [...opened.objectStoreNames];
  const tx = opened.transaction(names, 'readwrite');
  names.forEach((name) => tx.objectStore(name).clear());
  await new Promise((resolve) => (tx.oncomplete = resolve));

  Object.assign(server, {
    games: [{ id: SERVER_ID }],
    serverConnected: true,
    saveTemplates: true,
  });
  server.loadGameFromServer.mockReset().mockResolvedValue(table('From server'));
  container = document.createElement('div');
  root = createRoot(container);
});
afterEach(() => act(() => root.unmount()));

describe('the origin of a game played from the game manager', () => {
  it('is the server for a server game, which is loaded from its offline copy', async () => {
    await showManager();
    await act(() => manager.prepareToPlay(SERVER_ID, 'server'));
    server.loadGameFromServer.mockClear();
    expect(await open()).toMatchObject({ origin: 'server', game: { name: 'From server' } });
    expect(server.loadGameFromServer).not.toHaveBeenCalled();
    // the mark is no part of the game: it must not reach tables, exports or the server
    expect(await db.getTabletopGame(SERVER_ID)).not.toHaveProperty('serverCopy');
  });

  it('stays the server when the copy is played while the server is away', async () => {
    await db.saveTabletopGame(table('Copy'), true);
    Object.assign(server, { games: [], serverConnected: false });
    await showManager();
    await act(() => manager.prepareToPlay(SERVER_ID, 'local'));
    expect((await open())?.origin).toBe('server');
  });

  it('is the device for a game that exists only there', async () => {
    await db.saveTabletopGame(table('Mine', 'mine'));
    await showManager();
    await act(() => manager.prepareToPlay('mine', 'local'));
    expect((await open('mine'))?.origin).toBe('device');
  });

  it('becomes the device once the server no longer has the game', async () => {
    await db.saveTabletopGame(table('Copy'), true);
    server.games = [];
    await showManager();
    await act(() => manager.prepareToPlay(SERVER_ID, 'local'));
    expect((await open())?.origin).toBe('device');
  });

  it('becomes the device when the game is deleted on the server here', async () => {
    await db.saveTabletopGame(table('Copy'), true);
    await showManager();
    await act(() => manager.remove(SERVER_ID, 'server'));
    expect(await open()).toMatchObject({ origin: 'device', game: { name: 'Copy' } });
  });

  it('is told by the id for a record of an older version', async () => {
    await putOldRecord(SERVER_ID);
    await putOldRecord('my-game');
    expect((await open())?.origin).toBe('server');
    expect((await open('my-game'))?.origin).toBe('device');
  });
});

describe('the origin of a Workshop game played right after its import', () => {
  const importGame = async () => {
    await act(async () => root.render(<Workshop />));
    await act(() => workshop.loadMeta('2912345678'));
    await act(() => workshop.importViaServer());
    expect(workshop).toMatchObject({ status: 'success', error: null });
    return workshop.game!.id;
  };

  it('is the server when the game was stored there', async () => {
    vi.mocked(storeWorkshopGameOnServer).mockResolvedValue({
      id: SERVER_ID,
      name: 'Workshop game',
      widgetCount: 0,
      cardCount: 0,
      updatedAt: 1,
      missingImages: [],
    });
    expect(await importGame()).toBe(SERVER_ID);
    expect((await open())?.origin).toBe('server');
  });

  it('is the device when the server did not take the game', async () => {
    vi.mocked(storeWorkshopGameOnServer).mockRejectedValue(new Error('HTTP 403'));
    expect((await open(await importGame()))?.origin).toBe('device');
  });
});

describe('the template buttons of a server game with an offline copy', () => {
  beforeEach(() => db.saveTabletopGame(table('Copy'), true));

  it('store the template on the server, and new tables here start from it', async () => {
    await showDialog(['saveTemplate']);
    await act(async () => void (await saves.saveTemplate()));
    expect(saveTemplateOnServer).toHaveBeenCalledOnce();
    expect(await open()).toMatchObject({ origin: 'server', game: { name: 'Table now' } });
  });

  it('offer to reset a template stored on this device earlier', async () => {
    await db.putLocalTemplate(table('Device template'));
    server.saveTemplates = false;
    expect((await open())?.game.name).toBe('Device template');
    await showDialog(['resetTemplate']);
    await act(async () => void (await saves.resetLocalTemplate()));
    expect(buttons()).toEqual([]);
    expect((await open())?.game.name).toBe('Copy');
  });

  it('replace a template stored on this device by the new one of the server', async () => {
    await db.putLocalTemplate(table('Device template'));
    await showDialog(['saveTemplate', 'resetTemplate']);
    await act(async () => void (await saves.saveTemplate()));
    expect(await db.getLocalTemplate(SERVER_ID)).toBeNull();
    expect((await open())?.game.name).toBe('Table now');
  });
});
