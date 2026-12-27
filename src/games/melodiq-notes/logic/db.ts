import Dexie, { type EntityTable } from 'dexie';

// ---------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------

/**
 * A sheet-music file that has been imported from the local file system: what the lists need.
 * Its content is the `StoredSongFile` with the same id, so a list never loads files (#1451).
 */
export interface StoredSheetMusic {
  /** Generated on import; `syncFilesFromInput` derives it from the path. */
  id: string;
  title: string;
  artist: string;
  /** Detected or inferred BPM from the score. */
  baseBpm: number;
  /** Original file name; a remembered device song is found by it (#1450). */
  fileName: string;
  /** ID of the folder this song came from, if any. */
  folderId?: string;
  addedAt: number;
  stems?: Partial<Record<string, string>>;
  sync_offset_ms?: number;
}

/** The content of a stored song, read only when the song is opened. */
export interface StoredSongFile {
  /** The id of its `StoredSheetMusic`. */
  id: string;
  /** MusicXML text of a .xml / .musicxml file. Older rows hold the text of an extracted .mxl too. */
  xmlContent?: string;
  /** The file as read, for .mid / .midi / .gp / .mxl (#697). Either this or `xmlContent` is set. */
  scoreData?: ArrayBuffer;
}

/** A directory handle persisted in IDB so the user can re-sync without re-picking. */
export interface StoredFolderHandle {
  /** UUID generated on first pick. */
  id: string;
  handle: FileSystemDirectoryHandle;
  name: string;
  updatedAt: number;
}

// ---------------------------------------------------------------------------
// Database definition
// ---------------------------------------------------------------------------

type MelodiqNotesDatabase = Dexie & {
  songs: EntityTable<StoredSheetMusic, 'id'>;
  songFiles: EntityTable<StoredSongFile, 'id'>;
  folders: EntityTable<StoredFolderHandle, 'id'>;
};

const db = new Dexie('MelodiqNotesDB') as MelodiqNotesDatabase;

db.version(1).stores({
  songs: 'id, title, artist, folderId, addedAt',
  folders: 'id, name, updatedAt',
});

// v2: file content apart from the list rows (#1451), lookup by file name (#1450)
db.version(2)
  .stores({
    songs: 'id, title, artist, folderId, addedAt, fileName',
    songFiles: 'id',
  })
  .upgrade(async (tx) => {
    const songs = tx.table<StoredSheetMusic & StoredSongFile, string>('songs');
    const songFiles = tx.table<StoredSongFile, string>('songFiles');
    // one row at a time: the files of a whole library may not fit into memory
    for (const id of await songs.toCollection().primaryKeys()) {
      const row = await songs.get(id);
      if (!row) continue;
      const { xmlContent, scoreData, ...song } = row;
      await songFiles.put({ id, ...(scoreData ? { scoreData } : { xmlContent }) });
      await songs.put(song);
    }
  });

export { db };
