/** #1770: a deleted game leaves nothing behind that a later game with its name would pick up. */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createGameSourceLoaders } from '../gameSourceLoaders';
import { validateAndSanitizeGame } from '../gameValidator';
import { replaceLegacyCopy } from '../legacyGameId';
import * as db from '../tabletopStorage';

const ID = 'my-game';
const SERVER_ID = '0123456789abcdef';
const table = (id: string, legacyId?: string) => ({
  ...validateAndSanitizeGame({ id, name: 'My game' }),
  ...(legacyId ? { legacyId } : {}),
});
const savesOf = async (id: string) => (await db.listNamedSaves(id)).map((s) => s.id);
const store = async (id: string) => {
  await db.saveTabletopGame(table(id));
  await db.putNamedSave({ id: `save-${id}`, gameId: id, name: 'Round 1', game: table(id) });
  await db.putLocalTemplate(table(id));
  await db.saveTabletopSession(db.sessionKey(null, id), table(id));
  await db.saveTabletopSession(db.sessionKey('ROOM', id), table(id));
};

beforeEach(async () => {
  const opened = await db.openTabletopDb();
  const names = [...opened.objectStoreNames];
  const tx = opened.transaction(names, 'readwrite');
  names.forEach((name) => tx.objectStore(name).clear());
  await new Promise((resolve) => (tx.oncomplete = resolve));
});

describe('deleting a game of this device', () => {
  it('removes its tables, saves and template, not those of another game', async () => {
    await store(ID);
    await store('other');
    await db.deleteTabletopGame(ID);
    expect(await db.getTabletopGame(ID)).toBeNull();
    expect(await db.getLocalTemplate(ID)).toBeNull();
    expect(await db.hasTabletopSession(ID)).toBe(false);
    expect(await savesOf(ID)).toEqual([]);

    expect(await db.getTabletopGame('other')).not.toBeNull();
    expect(await db.getLocalTemplate('other')).not.toBeNull();
    expect(await db.getTabletopSession(db.sessionKey('ROOM', 'other'))).not.toBeNull();
    expect(await savesOf('other')).toEqual(['save-other']);
  });

  it('starts a game imported again under the same name from its file', async () => {
    await store(ID);
    await db.deleteTabletopGame(ID);
    await db.saveTabletopGame(table(ID));
    const loaders = createGameSourceLoaders(ID, db.sessionKey(null, ID));
    expect(await loaders.session()).toBeNull();
  });

  it('keeps the saves a server game still lists under this id', async () => {
    await store(ID);
    await db.saveTabletopGame(table(SERVER_ID, ID), true);
    await db.deleteTabletopGame(ID);
    expect(await savesOf(ID)).toEqual([`save-${ID}`]);
    expect(await db.hasTabletopSession(ID)).toBe(false);
  });

  it('keeps the tables and saves of a server game whose offline copy goes', async () => {
    await store(SERVER_ID);
    await db.saveTabletopGame(table(SERVER_ID), true);
    await db.deleteTabletopGame(SERVER_ID);
    expect(await db.getTabletopGame(SERVER_ID)).toBeNull();
    expect(await db.hasTabletopSession(SERVER_ID)).toBe(true);
    expect(await savesOf(SERVER_ID)).toEqual([`save-${SERVER_ID}`]);
  });
});

it('replacing an old offline copy keeps the saves made under its id', async () => {
  await db.saveTabletopGame(table(ID));
  await db.putNamedSave({ id: 's', gameId: ID, name: 'Round 1', game: table(ID) });
  await replaceLegacyCopy(table(SERVER_ID, ID));
  expect(await db.getTabletopGame(ID)).toBeNull();
  expect(await savesOf(ID)).toEqual(['s']);
});
