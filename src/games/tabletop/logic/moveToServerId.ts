/**
 * What this device stored for a game follows it to its server id [ID: GAME-TABLETOP-MOVE-ID]
 *
 * "Save to server" uploads a device game, and the server gives it an id of its own. Named saves,
 * running tables and the default template are found by game id, so they move along (#1347). The old
 * id is not uploaded as `legacyId`: other devices would then list the saves of an unrelated game
 * that happens to have the same id.
 */
import { cursorCollect, requestToPromise, runWithStores } from '../../../modules/async-game';
import {
  openTabletopDb,
  sessionKey,
  STORE_GAMES,
  STORE_LOCAL_TEMPLATES,
  STORE_NAMED_SAVES,
  STORE_SESSIONS,
  type TabletopLocalTemplate,
  type TabletopNamedSave,
  type TabletopSessionRecord,
} from './tabletopStorage';

/**
 * Removes the uploaded device game and files everything else under `serverId`, all or nothing.
 * The server may answer with the id the game already has (an offline copy of a game that was
 * deleted there); then only the game itself goes.
 */
export async function moveToServerId(gameId: string, serverId: string): Promise<void> {
  const stores = [STORE_GAMES, STORE_NAMED_SAVES, STORE_SESSIONS, STORE_LOCAL_TEMPLATES];
  return runWithStores(openTabletopDb, stores, 'readwrite', async (tx) => {
    tx.objectStore(STORE_GAMES).delete(gameId);
    if (serverId === gameId) return;
    const underServerId = <T extends { game: object }>(record: T): T => ({
      ...record,
      game: { ...record.game, id: serverId },
    });

    const saves = tx.objectStore(STORE_NAMED_SAVES);
    const ownSaves = await cursorCollect<TabletopNamedSave>(
      saves.index('gameId').openCursor(IDBKeyRange.only(gameId)),
    );
    for (const save of ownSaves) saves.put({ ...underServerId(save), gameId: serverId });

    const templates = tx.objectStore(STORE_LOCAL_TEMPLATES);
    const template = await requestToPromise<TabletopLocalTemplate | undefined>(
      templates.get(gameId),
    );
    if (template) {
      templates.put({ ...underServerId(template), gameId: serverId });
      templates.delete(gameId);
    }

    const sessions = tx.objectStore(STORE_SESSIONS);
    for (const key of (await requestToPromise(sessions.getAllKeys())).map(String)) {
      if (!key.endsWith(`:${gameId}`)) continue;
      const session = await requestToPromise<TabletopSessionRecord>(sessions.get(key));
      // a key that only ends alike belongs to another game
      if (session.game.id !== gameId) continue;
      const newKey = `${key.slice(0, -gameId.length)}${serverId}`;
      sessions.put({ ...underServerId(session), key: newKey });
      // a party room's page still names the old id and has to survive a reload
      if (key === sessionKey(null, gameId)) sessions.delete(key);
    }
  });
}
