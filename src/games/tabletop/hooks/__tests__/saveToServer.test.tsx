// @vitest-environment happy-dom
/**
 * #1347: "Save to server" gives a game a new id; what this device stored for it moves along.
 * Runs the real storage on an in-memory IndexedDB; the upload itself is a stub.
 */
import 'fake-indexeddb/auto';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { companionRequest } from '../../../../lib/companion/companionHttp';
import { resolveTableGame } from '../../logic/gameSource';
import { createGameSourceLoaders } from '../../logic/gameSourceLoaders';
import { validateAndSanitizeGame } from '../../logic/gameValidator';
import { saveGameOnServer, type ServerGameEntry } from '../../logic/tabletopServerApi';
import * as db from '../../logic/tabletopStorage';
import { useGameManager } from '../useGameManager';

vi.mock('../useTabletopGames', () => {
  const server = { games: [], serverConnected: true, refresh: () => Promise.resolve() };
  return { useTabletopGames: () => server };
});
vi.mock('../../logic/tabletopServerApi', async (original) => ({
  ...(await original<object>()),
  saveGameOnServer: vi.fn(),
}));
vi.mock('../../../../lib/companion/companionHttp', async (original) => ({
  ...(await original<object>()),
  companionRequest: vi.fn(),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const DEVICE_ID = 'my-game';
const SERVER_ID = '0123456789abcdef';
const table = (name: string, id = DEVICE_ID) => validateAndSanitizeGame({ id, name });
const upload = vi.mocked(saveGameOnServer);
const answerWith = (id: string) =>
  upload.mockResolvedValue({ ...({ id, name: 'My Game' } as ServerGameEntry), missingImages: [] });

const readAll = async () => {
  const open = await db.openTabletopDb();
  const names = [...open.objectStoreNames];
  const tx = open.transaction(names, 'readonly');
  const requests = names.map((name) => [name, tx.objectStore(name).getAll()] as const);
  await new Promise((resolve) => (tx.oncomplete = resolve));
  return Object.fromEntries(requests.map(([name, request]) => [name, request.result]));
};
const savesOf = async (id: string) => (await db.listNamedSaves(id)).map((s) => s.name);
/** What opening the game shows; `room` null is a table on this device alone. */
const open = async (id: string, room: string | null = null) =>
  resolveTableGame(id, {
    ...createGameSourceLoaders(id, db.sessionKey(room, id)),
    starterGame: async () => null,
    serverGame: null,
  });

let manager: ReturnType<typeof useGameManager>;
let root: Root;
function Host() {
  const result = useGameManager(true);
  useEffect(() => {
    manager = result;
  });
  return null;
}
const saveToServer = () => act(() => manager.saveToServer(DEVICE_ID));

beforeEach(async () => {
  vi.mocked(companionRequest).mockReset().mockResolvedValue({ saves: [] });
  const opened = await db.openTabletopDb();
  const names = [...opened.objectStoreNames];
  const tx = opened.transaction(names, 'readwrite');
  names.forEach((name) => tx.objectStore(name).clear());
  await new Promise((resolve) => (tx.oncomplete = resolve));

  await db.saveTabletopGame(table('My Game'));
  await db.putNamedSave({ id: 's1', gameId: DEVICE_ID, name: 'Round 1', game: table('My Game') });
  await db.putNamedSave({ id: 's2', gameId: DEVICE_ID, name: 'Round 2', game: table('My Game') });
  await db.putNamedSave({ id: 's3', gameId: 'other', name: 'Other', game: table('O', 'other') });
  answerWith(SERVER_ID);
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Host />));
});
afterEach(() => {
  act(() => root.unmount());
  upload.mockReset();
});

describe('a device game saved to the server', () => {
  it('lists its named saves under the server id, with their dates', async () => {
    const before = await db.getNamedSave('s1');
    await saveToServer();
    expect(manager.notice).toEqual({ kind: 'saved', name: 'My Game' });
    expect((await savesOf(SERVER_ID)).sort()).toEqual(['Round 1', 'Round 2']);
    expect(await savesOf(DEVICE_ID)).toEqual([]);
    expect(await savesOf('other')).toEqual(['Other']);
    expect(await db.getNamedSave('s1')).toMatchObject({
      savedAt: before!.savedAt,
      game: { id: SERVER_ID, name: 'My Game' },
    });
    expect(await db.getTabletopGame(DEVICE_ID)).toBeNull();
  });

  it('resumes its running table', async () => {
    await db.saveTabletopSession(db.sessionKey(null, DEVICE_ID), table('Moved on'));
    await saveToServer();
    expect(await open(SERVER_ID)).toMatchObject({
      startedFrom: 'session',
      game: { id: SERVER_ID, name: 'Moved on' },
    });
    expect(await db.hasTabletopSession(DEVICE_ID)).toBe(false);
  });

  it('resumes in a party room, whose page may still name the old id', async () => {
    await db.saveTabletopSession(db.sessionKey('R1', DEVICE_ID), table('In the room'));
    await db.saveTabletopSession(db.sessionKey('R1', 'other'), table('Other table', 'other'));
    await saveToServer();
    for (const id of [SERVER_ID, DEVICE_ID]) {
      expect(await open(id, 'R1')).toMatchObject({ game: { id, name: 'In the room' } });
    }
    expect(await open('other', 'R1')).toMatchObject({ game: { name: 'Other table' } });
  });

  it('starts from its default template once it is played', async () => {
    await db.putLocalTemplate(table('Set up'));
    await saveToServer();
    expect(await db.getLocalTemplate(DEVICE_ID)).toBeNull();
    // playing it from the game manager keeps a copy on this device
    await db.saveTabletopGame(table('My Game', SERVER_ID));
    expect(await open(SERVER_ID)).toMatchObject({
      startedFrom: 'template',
      game: { id: SERVER_ID, name: 'Set up' },
    });
  });

  it('keeps everything when the server gives it the id it already had', async () => {
    // the game was deleted on the server, its offline copy is saved there again
    answerWith(DEVICE_ID);
    await db.saveTabletopSession(db.sessionKey(null, DEVICE_ID), table('Moved on'));
    await db.putLocalTemplate(table('Set up'));
    const before = await readAll();
    await saveToServer();
    expect(await readAll()).toEqual({ ...before, custom_games: [] });
  });

  it('changes nothing on this device when the upload fails', async () => {
    upload.mockRejectedValue(new Error('HTTP 500'));
    await db.saveTabletopSession(db.sessionKey(null, DEVICE_ID), table('Moved on'));
    await db.putLocalTemplate(table('Set up'));
    const before = await readAll();
    await saveToServer();
    expect(manager.notice).toEqual({ kind: 'error', error: 'HTTP 500' });
    expect(await readAll()).toEqual(before);
  });
});

describe('the saves of the moved game on the server (#1356)', () => {
  const request = vi.mocked(companionRequest);
  const save = (id: string, mine: boolean) => ({ id, mine, gameId: DEVICE_ID });
  const moves = () => request.mock.calls.filter(([, init]) => init?.method === 'PUT');

  it('are filed under the server id, those of others stay', async () => {
    request.mockResolvedValue({ saves: [save('a', true), save('b', false), save('c', true)] });
    await saveToServer();
    expect(request.mock.calls[0][0]).toBe(`/api/tabletop/saves?gameId=${DEVICE_ID}`);
    expect(moves().map(([path, init]) => [path, init?.body])).toEqual([
      ['/api/tabletop/saves/a/game-id', JSON.stringify({ gameId: SERVER_ID })],
      ['/api/tabletop/saves/c/game-id', JSON.stringify({ gameId: SERVER_ID })],
    ]);
  });

  it('do not stop the move of the game when the server cannot move them', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    request.mockImplementation(async (_, init) => {
      if (init?.method === 'PUT') throw new Error('HTTP 404');
      return { saves: [save('a', true), save('c', true)] } as never;
    });
    await saveToServer();
    expect(moves()).toHaveLength(2);
    expect(warn).toHaveBeenCalledOnce();
    expect(manager.notice).toEqual({ kind: 'saved', name: 'My Game' });
    expect(await db.getTabletopGame(DEVICE_ID)).toBeNull();
    warn.mockRestore();
  });

  it('are left alone when the game keeps its id', async () => {
    answerWith(DEVICE_ID);
    await saveToServer();
    expect(request).not.toHaveBeenCalled();
  });
});
