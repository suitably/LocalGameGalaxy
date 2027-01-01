import Dexie, { type EntityTable } from 'dexie';
import type { SeparationFailure } from './logic/separationFailure';
import type { SongScore } from '../../lib/companion/songScoresApi';

interface Playlist {
  id: string; // uuid
  name: string;
  songs: string[]; // array of song IDs
  creatorToken?: string; // backend token that created it, if any
  isGlobal?: boolean; // if fetched from backend and creatorToken != currentToken
  updatedAt: number;
}

/** Where a song is: companion server, a folder opened in the browser, or the Android app itself. */
export type SongSource = 'server' | 'local' | 'device';
export interface SongOrigin {
  hostId: string;
  name: string;
}

export interface Song {
  id: string; // hash or unique identifier
  libraryId?: string; // ID of the library this song belongs to
  source?: SongSource;
  title: string;
  artist: string;
  bpm?: number;
  gap?: number;
  hasCover?: boolean;
  hasVideo?: boolean;
  cover?: string | Blob | FileSystemFileHandle;
  coverThumbnail?: string;
  background?: string | Blob | FileSystemFileHandle;
  audio?: string | Blob | FileSystemFileHandle;
  originalAudio?: string | Blob | FileSystemFileHandle;
  instrumentalAudio?: string | Blob | FileSystemFileHandle;
  vocalsAudio?: string | Blob | FileSystemFileHandle;
  hasSeparation?: boolean;
  video?: string | Blob | FileSystemFileHandle;
  dirPath?: string;
  updatedAt?: number;
  duration?: number;
  year?: string;
  genre?: string;
  language?: string;
  edition?: string;
  album?: string;
  txtContent?: string;
  /** The server downloaded audio and video from the same page, so they need no `#VIDEOGAP`. */
  isOneDownload?: boolean;
  /** Sheet music in the song folder (companion server); sung when there is no `txtContent` (#604). */
  scores?: SongScore[];
  /** Set for a song of another of the owner's devices, played through this device's server. */
  origin?: SongOrigin;
}

export interface SongMeta {
  /** See `Song.origin`. */
  origin?: SongOrigin;
  id: string;
  libraryId?: string;
  source?: SongSource;
  title: string;
  artist: string;
  bpm?: number;
  duration?: number;
  year?: string;
  genre?: string;
  language?: string;
  edition?: string;
  album?: string;
  cover?: string | Blob | FileSystemFileHandle;
  coverThumbnail?: string;
  video?: string | Blob | FileSystemFileHandle;
  audio?: string | Blob | FileSystemFileHandle;
  originalAudio?: string | Blob | FileSystemFileHandle;
  instrumentalAudio?: string | Blob | FileSystemFileHandle;
  vocalsAudio?: string | Blob | FileSystemFileHandle;
  hasSeparation?: boolean;
  /** Last vocal separation failed on the server (#944); dropped once stems exist. */
  separationFailure?: SeparationFailure;
  hasCover?: boolean;
  hasVideo?: boolean;
  usdbId?: number;
  /** See `Song.isOneDownload`. */
  isOneDownload?: boolean;
  txtPath?: string;
  scores?: SongScore[];
  isDownloading?: boolean;
  jobId?: string;
  requester?: string;
  requesterId?: string;
}

export interface Score {
  id?: number;
  songId: string;
  profileId: string;
  score: number;
  date: string;
  difficulty?: string;
}

interface StoredDirectoryHandle {
  id: string;
  handle: FileSystemDirectoryHandle;
  name: string;
  updatedAt: number;
}

const db = new Dexie('MelodiqDB') as Dexie & {
  scores: EntityTable<Score, 'id'>;
  playlists: EntityTable<Playlist, 'id'>;
  folderHandles: EntityTable<StoredDirectoryHandle, 'id'>;
};

// Version 10: Added playlists table
db.version(10)
  .stores({
    scores: '++id, songId, profileId, score, date, difficulty',
    playlists: 'id, name, creatorToken, isGlobal, updatedAt',
  })
  .upgrade(() => {
    // Initialization for upgrade if needed
  });

// Version 11: Added folderHandles table for File System Access API Lite mode
db.version(11).stores({
  folderHandles: 'id, name, updatedAt',
});

export default db;
