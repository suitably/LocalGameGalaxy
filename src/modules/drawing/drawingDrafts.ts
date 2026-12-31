/**
 * Drawings that are not sent yet, kept on this device [ID: MODULE-DRAWING-DRAFTS]
 *
 * One draft per game and player, with the turn it was drawn for: another player or a later turn
 * never gets it, and a new draft replaces the old one. IndexedDB, because a drawing may hold
 * pictures. Nothing here throws: without a draft the player only starts with an empty canvas.
 */
import { createDatabaseExports, requestToPromise } from '../async-game';

export interface DrawingDraftKey {
  /** The game the drawing belongs to; unique on this device. */
  gameId: string;
  /** Tells the player's turns in this game apart. */
  turn: string;
  playerId: string;
}

interface StoredDraft extends DrawingDraftKey {
  canvasData: string;
  savedAt: number;
}

const DB_NAME = 'galaxy_drawing_drafts';
const STORE = 'drafts';
/** Turns that end on another device leave their draft behind. */
const KEEP_MS = 60 * 24 * 60 * 60 * 1000;
/** The canvas opens without its draft when the database does not answer. */
const LOAD_TIMEOUT_MS = 3000;

const db = createDatabaseExports(DB_NAME, 1, (event) => {
  const { result } = event.target as IDBOpenDBRequest;
  result
    .createObjectStore(STORE, { keyPath: ['gameId', 'playerId'] })
    .createIndex('bySavedAt', 'savedAt');
});

const warn = (error: unknown) => console.warn('[drawingDrafts] Draft storage failed', error);

export const saveDrawingDraft = (key: DrawingDraftKey, canvasData: string): Promise<void> => {
  const draft: StoredDraft = { ...key, canvasData, savedAt: Date.now() };
  return db
    .withStore(STORE, 'readwrite', (store, transaction) => {
      store.put(draft);
      transaction.commit(); // the page may be closing
    })
    .catch(warn);
};

/** Removes the draft of this turn; a draft of another turn stays. */
export const removeDrawingDraft = ({ gameId, turn, playerId }: DrawingDraftKey): Promise<void> =>
  db
    .withStore(STORE, 'readwrite', async (store) => {
      const id = [gameId, playerId];
      const stored: StoredDraft | undefined = await requestToPromise(store.get(id));
      if (stored?.turn === turn) await requestToPromise(store.delete(id));
    })
    .catch(warn);

/** Removes every player's draft of a deleted game. */
export const removeDrawingDraftsOfGame = (gameId: string): Promise<void> =>
  db
    .withStore(STORE, 'readwrite', async (store) => {
      // Arrays sort after strings, so this is every key that starts with the game.
      await requestToPromise(store.delete(IDBKeyRange.bound([gameId], [gameId, []])));
    })
    .catch(warn);

const readDraft = ({ gameId, turn, playerId }: DrawingDraftKey): Promise<string | null> =>
  db.withStore(STORE, 'readwrite', async (store) => {
    const old = IDBKeyRange.upperBound(Date.now() - KEEP_MS);
    for (const key of await requestToPromise(store.index('bySavedAt').getAllKeys(old))) {
      await requestToPromise(store.delete(key));
    }
    const stored: StoredDraft | undefined = await requestToPromise(store.get([gameId, playerId]));
    return stored?.turn === turn ? stored.canvasData : null;
  });

/** The drawing kept for this turn, or `null`. */
export const loadDrawingDraft = (key: DrawingDraftKey): Promise<string | null> => {
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), LOAD_TIMEOUT_MS));
  const read = readDraft(key).catch((error: unknown) => {
    warn(error);
    return null;
  });
  return Promise.race([read, timeout]);
};
