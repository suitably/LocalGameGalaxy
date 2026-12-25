/**
 * Folder-sync for MelodiQ Notes.
 *
 * Provides two complementary entry points:
 *   1. `pickAndSyncFolder()` — uses the File System Access API (modern browsers).
 *   2. `syncFilesFromInput()` — accepts a FileList from an <input webkitdirectory> (fallback).
 *
 * Both functions scan the picked tree for .xml / .musicxml / .mxl / .mid / .gp files, read them
 * via `readScoreFile` (through `storedSongFromScore`), persist results in the Dexie DB, and
 * return the list of successfully imported songs.
 */

import { v4 as uuidv4 } from 'uuid';
import { isScoreFileName, storedSongFromScore, type ImportedSong } from './deviceSong';
import { db, type StoredSheetMusic, type StoredFolderHandle } from './db';

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Converts a browser File handle to its library rows.
 * Returns `null` when the file cannot be parsed (logged, not thrown).
 */
async function fileToStoredSong(
  file: File,
  ids: { id: string; folderId?: string },
): Promise<ImportedSong | null> {
  try {
    return storedSongFromScore(file.name, await file.arrayBuffer(), {
      ...ids,
      addedAt: Date.now(),
    });
  } catch (err) {
    console.warn(`[MelodiqNotes] Could not parse "${file.name}":`, err);
    return null;
  }
}

/** Removes the given songs and stores the imported ones, list rows and contents together. */
async function replaceSongs(
  findStale: () => PromiseLike<string[]>,
  imported: readonly ImportedSong[],
): Promise<void> {
  await db.transaction('rw', db.songs, db.songFiles, async () => {
    const stale = await findStale();
    await db.songs.bulkDelete(stale);
    await db.songFiles.bulkDelete(stale);
    await db.songs.bulkPut(imported.map((i) => i.song));
    await db.songFiles.bulkPut(imported.map((i) => i.file));
  });
}

const songIdsOfFolder = (folderId: string) =>
  db.songs.where('folderId').equals(folderId).primaryKeys();

/** Ids of the file-input fallback start with this; the path of the file or folder follows. */
const INPUT_ID = 'input:';

/** What identifies a file of the fallback: its path below (and with) the picked folder. */
function inputIds(file: File): { id: string; folderId?: string } {
  const path = file.webkitRelativePath;
  if (!path) return { id: `${INPUT_ID}/${file.name}` };
  return { id: INPUT_ID + path, folderId: INPUT_ID + path.split('/')[0] };
}

/**
 * Cross-browser helper: returns an async iterable of [name, handle] entries.
 * `FileSystemDirectoryHandle` has `.entries()` in Chromium but the TS DOM lib
 * does not yet expose it, so we cast via a local interface.
 */
interface DirectoryHandleWithEntries {
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
}

/**
 * Recursively walks a FileSystemDirectoryHandle and yields every File whose
 * name matches a supported sheet-music extension.
 */
async function* walkDirectory(dirHandle: FileSystemDirectoryHandle): AsyncGenerator<File> {
  const iterable = (dirHandle as unknown as DirectoryHandleWithEntries).entries();
  for await (const [, entry] of iterable) {
    if (entry.kind === 'file') {
      if (isScoreFileName(entry.name)) {
        yield await (entry as FileSystemFileHandle).getFile();
      }
    } else if (entry.kind === 'directory') {
      yield* walkDirectory(entry as FileSystemDirectoryHandle);
    }
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Returns `true` when the File System Access API is available. */
export function supportsDirectoryPicker(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker ===
      'function'
  );
}

export interface SyncResult {
  imported: StoredSheetMusic[];
  /** Number of files skipped due to parse errors. */
  skipped: number;
}

/** The stored record of this very directory; a name is no identity ("Scores" on two disks, #1630). */
async function findSameFolder(
  folders: readonly StoredFolderHandle[],
  dirHandle: FileSystemDirectoryHandle,
): Promise<StoredFolderHandle | undefined> {
  for (const folder of folders) {
    if (await folder.handle.isSameEntry(dirHandle)) return folder;
  }
  return undefined;
}

/**
 * Opens a system directory picker, persists the handle for future re-syncs,
 * and imports all sheet-music files found in the tree.
 *
 * Existing songs from the same folder are replaced so the library stays
 * up-to-date on each sync.
 */
export async function pickAndSyncFolder(): Promise<SyncResult> {
  const windowWithPicker = window as unknown as {
    showDirectoryPicker: (opts: { mode: string }) => Promise<FileSystemDirectoryHandle>;
  };
  const dirHandle = await windowWithPicker.showDirectoryPicker({ mode: 'read' });

  // Persist / update the handle for re-sync.
  const existingHandles = await db.folders.toArray();
  const existing = await findSameFolder(existingHandles, dirHandle);
  const folderId = existing?.id ?? uuidv4();

  const folderRecord: StoredFolderHandle = {
    id: folderId,
    handle: dirHandle,
    name: dirHandle.name,
    updatedAt: Date.now(),
  };
  await db.folders.put(folderRecord);

  return syncFromDirectoryHandle(dirHandle, folderId);
}

/**
 * Asks for read permission on a persisted handle. Browsers allow the prompt only while the
 * click that caused it is fresh, so call this synchronously from the click handler (#697).
 * `requestPermission` is a non-standard extension not yet in the TS DOM types.
 */
function requestReadPermission(handle: FileSystemDirectoryHandle): Promise<string> {
  type HandleWithPermission = { requestPermission: (opts: { mode: string }) => Promise<string> };
  return (handle as unknown as HandleWithPermission).requestPermission({ mode: 'read' });
}

/**
 * Re-syncs the given persisted folder handles (pass the already loaded list: reading the
 * database first would use up the click). Call it directly from a user gesture; every permission
 * prompt is raised before the first file is read. Silently skips handles whose permission was
 * denied or whose directory is gone. Handle persistence works in Chromium only.
 */
export async function resyncAllFolders(
  folders: readonly StoredFolderHandle[],
): Promise<SyncResult> {
  const permissions = folders.map((folder) =>
    requestReadPermission(folder.handle).catch(() => 'denied'),
  );
  const imported: StoredSheetMusic[] = [];
  let skipped = 0;

  for (const [index, folder] of folders.entries()) {
    try {
      if ((await permissions[index]) !== 'granted') continue;

      const result = await syncFromDirectoryHandle(folder.handle, folder.id);
      imported.push(...result.imported);
      skipped += result.skipped;

      await db.folders.update(folder.id, { updatedAt: Date.now() });
    } catch {
      console.warn(`[MelodiqNotes] Could not re-sync folder "${folder.name}".`);
    }
  }

  return { imported, skipped };
}

/**
 * Imports files from an `<input webkitdirectory>`, the fallback for browsers without
 * showDirectoryPicker. Such a file has no handle, only its path, so the path is its id: importing
 * a folder again replaces the songs it still holds (#1628). A path does not tell two folders of
 * the same name apart, so songs missing in the new import stay; the player can remove the folder.
 */
export async function syncFilesFromInput(files: ArrayLike<File>): Promise<SyncResult> {
  const imported: ImportedSong[] = [];
  let skipped = 0;

  for (const file of Array.from(files)) {
    if (!isScoreFileName(file.name)) continue;

    const song = await fileToStoredSong(file, inputIds(file));
    if (song) {
      imported.push(song);
    } else {
      skipped++;
    }
  }

  if (imported.length > 0) await replaceSongs(() => olderCopies(imported), imported);

  return { imported: imported.map((i) => i.song), skipped };
}

/** Copies that imports before #1628 stored under a random id and without a folder. */
function olderCopies(imported: readonly ImportedSong[]): PromiseLike<string[]> {
  const key = (s: StoredSheetMusic) => JSON.stringify([s.fileName, s.title, s.artist]);
  const keys = new Set(imported.map((i) => key(i.song)));
  return db.songs
    .where('fileName')
    .anyOf(imported.map((i) => i.song.fileName))
    .filter((s) => !s.folderId && !s.id.startsWith(INPUT_ID) && keys.has(key(s)))
    .primaryKeys();
}

export interface DeviceFolder {
  id: string;
  name: string;
  songCount: number;
}

/** The folders of the library: those with a handle, and those the file input imported. */
export function deviceFolders(
  folders: readonly Pick<StoredFolderHandle, 'id' | 'name'>[],
  songs: readonly Pick<StoredSheetMusic, 'folderId'>[],
): DeviceFolder[] {
  const counts = new Map(folders.map((f) => [f.id, 0]));
  for (const { folderId } of songs) {
    if (folderId) counts.set(folderId, (counts.get(folderId) ?? 0) + 1);
  }
  const names = new Map(folders.map((f) => [f.id, f.name]));
  return [...counts].map(([id, songCount]) => ({
    id,
    name: names.get(id) ?? id.replace(INPUT_ID, ''),
    songCount,
  }));
}

/** Removes a folder and all songs associated with it from the database. */
export async function removeFolder(folderId: string): Promise<void> {
  await db.transaction('rw', db.songs, db.songFiles, db.folders, async () => {
    await replaceSongs(() => songIdsOfFolder(folderId), []);
    await db.folders.delete(folderId);
  });
}

/** Removes one song from the database. */
export const removeSong = (id: string): Promise<void> => replaceSongs(async () => [id], []);

// ---------------------------------------------------------------------------
// Internal: shared sync logic
// ---------------------------------------------------------------------------

async function syncFromDirectoryHandle(
  dirHandle: FileSystemDirectoryHandle,
  folderId: string,
): Promise<SyncResult> {
  const imported: ImportedSong[] = [];
  let skipped = 0;

  for await (const file of walkDirectory(dirHandle)) {
    const song = await fileToStoredSong(file, { id: uuidv4(), folderId });
    if (song) {
      imported.push(song);
    } else {
      skipped++;
    }
  }

  // Replace all existing songs from this folder atomically.
  await replaceSongs(() => songIdsOfFolder(folderId), imported);

  return { imported: imported.map((i) => i.song), skipped };
}
