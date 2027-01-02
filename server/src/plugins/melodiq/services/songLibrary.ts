import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { serverConfig } from '../../../config';
import { serverStateDir } from '../../../core/stateDir';
import { formerSongIds, toCurrentSongIds } from './songIds';
import type { Song } from '../../../core/types';

/**
 * Melodiq song library per API user (#636, ADR-0010): favourites and playlists. The owner is the
 * requester id from `getRequester` (API key id, or `master`); tokens are never stored. Others see
 * a playlist only when it is `shared`, and only read it.
 */
export interface StoredPlaylist {
  id: string;
  name: string;
  songs: string[];
  ownerId: string;
  ownerName: string;
  shared: boolean;
  updatedAt: number;
}

interface LibraryFile {
  version: 1;
  favorites: Record<string, string[]>;
  playlists: StoredPlaylist[];
}

const LIBRARY_FILE = 'melodiq-library.json';
const LEGACY_PLAYLISTS_FILE = 'playlists.json';
/** Copy of the library file from before its song ids were replaced (#1290). */
const BACKUP_FILE = 'melodiq-library.before-1290.json';
const MAX_SONGS = 10000;
const MAX_NAME = 120;
const SONG_ID = /^[\w.:-]{1,256}$/;

let libraryFile: string | null = null;
let library: LibraryFile | null = null;

/** Valid, de-duplicated song ids (at most MAX_SONGS); null when `value` is not an array. */
export function parseSongIds(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const ids = value.filter((v): v is string => typeof v === 'string' && SONG_ID.test(v));
  return [...new Set(ids)].slice(0, MAX_SONGS);
}

export const parsePlaylistName = (value: unknown): string =>
  typeof value === 'string' ? value.trim().slice(0, MAX_NAME) : '';

/**
 * One-time import of the old shared `playlists.json` (non-destructive): the creator token is
 * resolved to its API key id and dropped; the old lists were visible to everyone, so `shared`.
 */
function importLegacyPlaylists(dir: string): StoredPlaylist[] {
  const file = path.join(dir, LEGACY_PLAYLISTS_FILE);
  if (!fs.existsSync(file)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((p: Record<string, unknown>) => {
      const name = parsePlaylistName(p?.name);
      if (typeof p?.id !== 'string' || !name) return [];
      const key = serverConfig.apiKeys.find((k) => k.token === p.creatorToken);
      return [
        {
          id: p.id,
          name,
          songs: parseSongIds(p.songs) ?? [],
          ownerId: key ? key.id : 'master',
          ownerName: key ? key.name : 'Master',
          shared: true,
          updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : Date.now(),
        },
      ];
    });
  } catch (e) {
    console.warn(
      '[SongLibrary] Could not import playlists.json:',
      e instanceof Error ? e.message : e,
    );
    return [];
  }
}

/**
 * The stored library, or null when there is none. Only a missing file counts as none (#1744): one
 * that cannot be read throws, so nothing is saved over it and the next request tries again; one
 * without a valid library is moved to `<name>.broken-<time>` first.
 */
function readLibraryFile(file: string): Partial<LibraryFile> | null {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf-8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    console.error(`[SongLibrary] Cannot read ${file}:`, e instanceof Error ? e.message : e);
    throw e;
  }
  try {
    const raw: unknown = JSON.parse(text);
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
  } catch {
    // reported below
  }
  const kept = `${file}.broken-${Date.now()}`;
  fs.renameSync(file, kept);
  console.error(
    `[SongLibrary] ${file} is damaged. It was kept as ${kept}; favourites and playlists start empty.`,
  );
  return null;
}

function load(): LibraryFile {
  if (library) return library;
  const dir = serverStateDir();
  libraryFile = libraryFile ?? path.join(dir, LIBRARY_FILE);
  const raw = readLibraryFile(libraryFile);
  if (raw) {
    library = {
      version: 1,
      favorites: raw.favorites && typeof raw.favorites === 'object' ? raw.favorites : {},
      playlists: Array.isArray(raw.playlists) ? raw.playlists : [],
    };
  } else {
    library = { version: 1, favorites: {}, playlists: importLegacyPlaylists(dir) };
    try {
      if (library.playlists.length > 0) save(library);
    } catch {
      // Logged; playlists.json is still there, so the lists are shown and nothing is lost
    }
  }
  return library;
}

/** A change that could not be written; nothing of it is kept (#2263). */
export class LibraryNotSavedError extends Error {
  readonly diskFull: boolean;

  constructor(cause: unknown) {
    const code = (cause as NodeJS.ErrnoException | null)?.code;
    const diskFull = code === 'ENOSPC' || code === 'EDQUOT';
    super(
      diskFull
        ? 'The disk of the server is full, the change was not saved'
        : 'The change could not be saved on the server',
      { cause },
    );
    this.name = 'LibraryNotSavedError';
    this.diskFull = diskFull;
  }
}

/**
 * Writes `next` and only then makes it the library, so a change that fails is not kept in memory
 * either. Callers pass a changed copy and never change the library in place.
 */
function save(next: LibraryFile): void {
  if (!libraryFile) return;
  // temp file + rename: a crash while writing leaves the old file
  const temp = `${libraryFile}.${process.pid}.tmp`;
  try {
    fs.mkdirSync(path.dirname(libraryFile), { recursive: true });
    fs.writeFileSync(temp, JSON.stringify(next, null, 2), { encoding: 'utf-8', flush: true });
    fs.renameSync(temp, libraryFile);
  } catch (e) {
    console.error('[SongLibrary] Failed to save:', e instanceof Error ? e.message : e);
    removeTemp(temp);
    throw new LibraryNotSavedError(e);
  }
  library = next;
}

/** Half a file would take up room on a full disk. */
function removeTemp(temp: string): void {
  try {
    fs.rmSync(temp, { force: true });
  } catch {
    // the error of the write is the one to report
  }
}

/** Former song id -> current ids, from the last scan; a list a client still sends may have them. */
let former = new Map<string, string[]>();

/**
 * Moves favourites and playlists from former song ids (#1290, #2604) to the current ones. Songs that
 * shared an id all take its place. Ids of songs the scan did not find stay, so a library that was
 * not mounted is caught up by a later scan; running it again changes nothing.
 */
export function migrateLibrarySongIds(songs: Pick<Song, 'id' | 'legacyId' | 'garbledId'>[]): void {
  former = formerSongIds(songs);
  const lib = load();
  const isOld = (ids: string[]) => ids.some((id) => former.has(id));
  const lists = [...Object.values(lib.favorites), ...lib.playlists.map((p) => p.songs)];
  if (!lists.some((ids) => Array.isArray(ids) && isOld(ids))) return;
  if (libraryFile && !backUpLibrary(libraryFile)) return;
  const current = (ids: string[]) => (Array.isArray(ids) ? toCurrentSongIds(ids, former) : ids);
  const next: LibraryFile = {
    ...lib,
    favorites: Object.fromEntries(
      Object.entries(lib.favorites).map(([owner, ids]) => [owner, current(ids)]),
    ),
    playlists: lib.playlists.map((p) => ({ ...p, songs: current(p.songs) })),
  };
  // Shown even when it cannot be written: the app finds no song for a former id. The next saved
  // change writes it, or the first scan after a restart does it again.
  library = next;
  save(next);
}

/** Keeps the first library file with old ids; false when it could not be copied. */
function backUpLibrary(file: string): boolean {
  const backup = path.join(path.dirname(file), BACKUP_FILE);
  try {
    if (fs.existsSync(file) && !fs.existsSync(backup)) fs.copyFileSync(file, backup);
    return true;
  } catch (e) {
    console.error('[SongLibrary] Song ids not updated, backup failed:', e);
    return false;
  }
}

export const getFavorites = (ownerId: string): string[] => load().favorites[ownerId] ?? [];

export function setFavorites(ownerId: string, songIds: string[]): string[] {
  const ids = toCurrentSongIds(songIds, former);
  const lib = load();
  save({ ...lib, favorites: { ...lib.favorites, [ownerId]: ids } });
  return ids;
}

/** Adds one song in front, or removes it; the other favourites stay as they are (#1294). */
export function setFavorite(ownerId: string, songId: string, on: boolean): string[] {
  const favorites = getFavorites(ownerId);
  // A former id can stand for several songs; removing also drops a former id still in the list
  const ids = toCurrentSongIds([songId], former);
  const next = on
    ? [...ids.filter((id) => !favorites.includes(id)), ...favorites].slice(0, MAX_SONGS)
    : favorites.filter((id) => id !== songId && !ids.includes(id));
  return setFavorites(ownerId, next);
}

/** The owner's playlists plus the playlists others share. */
export const listVisiblePlaylists = (ownerId: string): StoredPlaylist[] =>
  load().playlists.filter((p) => p.ownerId === ownerId || p.shared);

export const getPlaylist = (id: string): StoredPlaylist | undefined =>
  load().playlists.find((p) => p.id === id);

export function createPlaylist(
  owner: { id: string; name: string },
  input: { name: string; songs: string[]; shared: boolean },
): StoredPlaylist {
  const playlist: StoredPlaylist = {
    id: crypto.randomUUID(),
    ...input,
    songs: toCurrentSongIds(input.songs, former),
    ownerId: owner.id,
    ownerName: owner.name,
    updatedAt: Date.now(),
  };
  const lib = load();
  save({ ...lib, playlists: [...lib.playlists, playlist] });
  return playlist;
}

export function updatePlaylist(
  id: string,
  patch: Partial<Pick<StoredPlaylist, 'name' | 'songs' | 'shared'>>,
): StoredPlaylist | undefined {
  const playlist = getPlaylist(id);
  if (!playlist) return undefined;
  const changed: StoredPlaylist = { ...playlist, ...patch, updatedAt: Date.now() };
  if (patch.songs) changed.songs = toCurrentSongIds(patch.songs, former);
  const lib = load();
  save({ ...lib, playlists: lib.playlists.map((p) => (p === playlist ? changed : p)) });
  return changed;
}

/** Adds songs at the end; the ones it has already stay where they are (#1314). */
export function addPlaylistSongs(id: string, songIds: string[]): StoredPlaylist | undefined {
  const songs = getPlaylist(id)?.songs ?? [];
  const added = toCurrentSongIds(songIds, former).filter((songId) => !songs.includes(songId));
  return updatePlaylist(id, { songs: [...songs, ...added].slice(0, MAX_SONGS) });
}

/** Removes one song; a former id stands for all the songs it meant. */
export function removePlaylistSong(id: string, songId: string): StoredPlaylist | undefined {
  const songs = getPlaylist(id)?.songs ?? [];
  const gone = [songId, ...toCurrentSongIds([songId], former)];
  return updatePlaylist(id, { songs: songs.filter((s) => !gone.includes(s)) });
}

/**
 * Moves one song directly before or after another one. Without one of the two in the list (another
 * device removed it) the order stays, and a removed song does not come back.
 */
export function movePlaylistSong(
  id: string,
  songId: string,
  place: { side: 'before' | 'after'; songId: string },
): StoredPlaylist | undefined {
  const playlist = getPlaylist(id);
  if (!playlist) return undefined;
  const ids = toCurrentSongIds([songId], former);
  const moved = playlist.songs.filter((s) => ids.includes(s));
  const songs = playlist.songs.filter((s) => !ids.includes(s));
  const places = toCurrentSongIds([place.songId], former)
    .map((s) => songs.indexOf(s))
    .filter((i) => i >= 0);
  if (places.length === 0 || moved.length === 0) return playlist;
  songs.splice(
    place.side === 'before' ? Math.min(...places) : Math.max(...places) + 1,
    0,
    ...moved,
  );
  return updatePlaylist(id, { songs });
}

export function deletePlaylist(id: string): boolean {
  const lib = load();
  const playlists = lib.playlists.filter((p) => p.id !== id);
  if (playlists.length === lib.playlists.length) return false;
  save({ ...lib, playlists });
  return true;
}
