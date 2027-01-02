import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Song } from '../../../core/types';

const hashId = (parts: string[]): string =>
  crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 32);

const slashes = (p: string): string => p.replace(/\\/g, '/');

/** What the id of a song with a `.txt` is made of; `folder` is relative to the library. */
export interface SongIdSource {
  title: string;
  artist: string;
  folder: string;
  txtFile: string;
  /** False for a `.txt` in another encoding (Windows-1252). */
  isUtf8: boolean;
}

/** The id of a song with a `.txt` and no id in `song.json`: a hash over everything that names it. */
const derivedSongId = (s: Omit<SongIdSource, 'isUtf8'>): string =>
  hashId([s.artist, s.title, slashes(s.folder), s.txtFile]);

/**
 * The id before #1290: only the first 24 bytes of "artist-title-folder", so several songs could
 * share one. Needed to find the songs that stored favourites, playlists and scores mean.
 */
const legacySongId = (s: Pick<SongIdSource, 'title' | 'artist' | 'folder'>): string =>
  Buffer.from(`${s.artist}-${s.title}-${slashes(s.folder)}`, 'utf-8')
    .toString('base64')
    .replace(/[^a-zA-Z0-9]/g, '')
    .substring(0, 32);

/**
 * Title and artist as they were read before #2604 from a `.txt` that is not UTF-8: a replacement
 * character for each umlaut.
 */
const garbled = (source: SongIdSource): SongIdSource => {
  const read = (text: string) => text.replace(/[^\0-\x7f]/g, '\uFFFD');
  return { ...source, title: read(source.title), artist: read(source.artist) };
};

/**
 * Id and former ids of a song with a `.txt`. A `song.json` id wins, unless it is the old derived id
 * (written there with a label or a download source), which other songs may share.
 */
export function songIdsOf(
  source: SongIdSource,
  storedId: string,
): Pick<Song, 'id' | 'legacyId' | 'garbledId'> {
  const derived = derivedSongId(source);
  const legacyId = legacySongId(source.isUtf8 ? source : garbled(source));
  if (storedId && storedId !== legacyId && storedId !== derived) return { id: storedId };
  // also for a UTF-8 text: the first change to a song makes its `.txt` one, and a browser that
  // still has the old id may come later
  const garbledId = derivedSongId(garbled(source));
  return { id: derived, legacyId, ...(garbledId === derived ? {} : { garbledId }) };
}

type SongIds = Pick<Song, 'id' | 'legacyId' | 'garbledId'>;

/** The ids a song had before its current one. */
export const formerIdsOf = ({ legacyId, garbledId }: Omit<SongIds, 'id'>): string[] =>
  [legacyId, garbledId].filter((id) => id !== undefined);

/** Whether `id` is a former id of the song. */
export const hadSongId = (song: SongIds, id: string): boolean => formerIdsOf(song).includes(id);

/** Id of a second copy of a song (same names in another library directory). */
export const copySongId = (song: Pick<Song, 'id' | 'txtPath' | 'folder'>): string =>
  hashId([song.id, slashes(song.txtPath || song.folder)]);

/** Makes `song` such a second copy; its former id was made the same way. */
export function takeCopyId(song: Song): void {
  const { garbledId } = song;
  song.id = copySongId(song);
  if (garbledId) song.garbledId = copySongId({ ...song, id: garbledId });
}

/** Gives `song` its own id when another song that still exists in `songs` already has it. */
export function keepIdDistinct(song: Song, songs: Song[]): void {
  const taken = songs.some(
    (s) =>
      s.id === song.id &&
      (s.txtPath
        ? s.txtPath !== song.txtPath
        : path.resolve(s.folder) !== path.resolve(song.folder)) &&
      fs.existsSync(s.txtPath || s.folder),
  );
  if (taken) takeCopyId(song);
}

/**
 * A song by id for reading; a former id (a tab or queue from before the update) works as long as it
 * means one song. Changes and deletions look the exact id up instead.
 */
export function findSongById(songs: Song[], id: string): Song | undefined {
  const exact = songs.find((s) => s.id === id);
  if (exact) return exact;
  const former = songs.filter((s) => hadSongId(s, id));
  return former.length === 1 ? former[0] : undefined;
}

/** Former id -> the songs that had it. An id that is in use now is left out: it means that song. */
export function formerSongIds(songs: SongIds[]): Map<string, string[]> {
  const inUse = new Set(songs.map((s) => s.id));
  const map = new Map<string, string[]>();
  for (const song of songs) {
    for (const old of formerIdsOf(song)) {
      if (!inUse.has(old)) map.set(old, [...(map.get(old) ?? []), song.id]);
    }
  }
  return map;
}

/** `ids` with every former id replaced, in place, by all songs that had it; other ids stay. */
export const toCurrentSongIds = (ids: string[], former: Map<string, string[]>): string[] =>
  ids.some((id) => former.has(id))
    ? [...new Set(ids.flatMap((id) => former.get(id) ?? [id]))]
    : ids;

/** The `.txt` of a folder that takes the id in its `song.json`: the first by name. */
export const firstTxtOf = (dirFiles: string[]): string | undefined =>
  dirFiles.filter((f) => f.toLowerCase().endsWith('.txt')).sort()[0];

/** Whether the folder's `song.json` id is this song's. */
export async function ownsMetaId(song: Song): Promise<boolean> {
  if (!song.txtPath) return true;
  const files = await fs.promises.readdir(song.folder).catch(() => []);
  return firstTxtOf(files) === path.basename(song.txtPath);
}
