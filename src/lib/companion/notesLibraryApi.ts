/**
 * Writing to song folders on the companion server, as Melodiq Notes does [ID: LIB-COMPANION-NOTES]
 *
 * A song folder is the only store (#568): scores, their bar marks and Notes recordings are files
 * of the song; a new song without karaoke `.txt` gets a folder with `song.json`.
 */
import { companionRequest as request, companionUrl, jsonBody } from './companionHttp';
import { getHelperToken } from './companionSettings';
import type { CompanionSong, ScorePartSettings, StoredBarMarks } from './songScoresApi';

export interface StoredSongFile {
  file: string;
  kind: 'score' | 'recording';
  song?: CompanionSong;
}

export interface SongMetaInput {
  title?: string;
  artist?: string;
  /** Label per score file; an empty string removes it. */
  labels?: Record<string, string>;
}

const songPath = (id: string) => `/api/songs/${encodeURIComponent(id)}`;
const marksPath = (id: string, file: string) =>
  `${songPath(id)}/scores/${encodeURIComponent(file)}/marks`;

/** A new song folder without `.txt` (title, artist in `song.json`). */
export const createLibrarySong = (meta: { title: string; artist: string }) =>
  request<CompanionSong>('/api/songs', jsonBody('POST', meta));

export const updateSongMeta = (id: string, meta: SongMetaInput) =>
  request<CompanionSong>(`${songPath(id)}/meta`, jsonBody('PUT', meta));

/**
 * Stores a score or a recording; the server picks a free file name and says which it used.
 * `label` names a score in `song.json` (#563).
 */
export async function uploadSongFile(
  songId: string,
  file: File,
  label?: string,
): Promise<StoredSongFile> {
  const form = new FormData();
  form.append('file', file);
  if (label?.trim()) form.append('label', label.trim());
  return request<StoredSongFile>(`${songPath(songId)}/files`, { method: 'POST', body: form });
}

export const deleteSongFile = (songId: string, file: string) =>
  request<{ success: true }>(`${songPath(songId)}/files/${encodeURIComponent(file)}`, {
    method: 'DELETE',
  });

export async function getSongMarks(songId: string, file: string): Promise<StoredBarMarks | null> {
  try {
    return await request<StoredBarMarks>(marksPath(songId, file));
  } catch {
    return null;
  }
}

export const saveSongMarks = (songId: string, file: string, marks: StoredBarMarks) =>
  request<{ success: true }>(marksPath(songId, file), jsonBody('PUT', marks));

/** Replaces the hidden and renamed parts of a score in `song.json` (#564). */
export const saveScoreParts = (songId: string, file: string, parts: ScorePartSettings) =>
  request<CompanionSong>(
    `${songPath(songId)}/scores/${encodeURIComponent(file)}/parts`,
    jsonBody('PUT', { parts }),
  );

/** Removes the whole song folder (the UI offers it only for songs without karaoke `.txt`). */
export const deleteLibrarySong = (songId: string) =>
  request<{ success: true }>(songPath(songId), { method: 'DELETE' });

/** Link that downloads the whole song folder as a ZIP; the token rides in the query (plain link). */
export function songArchiveUrl(songId: string): string {
  const token = getHelperToken();
  const query = token ? `?token=${encodeURIComponent(token)}` : '';
  return companionUrl(`${songPath(songId)}/archive${query}`);
}

/** A name for that ZIP where the server's own (the folder) is not known. */
export const songArchiveName = ({ artist, title }: { artist?: string; title: string }): string =>
  `${[artist, title].filter(Boolean).join(' - ')}.zip`;

/**
 * Moves the scores and recordings of a song without `.txt` into another song, e.g. a Melodiq
 * song (#563); the source song is gone afterwards. `files`: new name of each moved score.
 */
export const mergeLibrarySong = (songId: string, intoId: string) =>
  request<{ song: CompanionSong; files: Record<string, string> }>(`${songPath(songId)}/merge`, {
    ...jsonBody('POST', { into: intoId }),
    timeoutMs: MERGE_LIMIT_MS,
  });

/** Result of the library re-scan; `migration` is null without management rights. */
export interface LibraryRescanResult {
  songs: number;
  migration: { migrated: number; failed: number } | null;
}

/** Up to 10 minutes for a scan that runs already, then the migration. */
const RESCAN_LIMIT_MS = 15 * 60_000;
/** A merge may copy recordings from one disk to another. */
const MERGE_LIMIT_MS = 5 * 60_000;

/** Full library scan without a server restart, plus the Notes migration of pieces not moved yet. */
export const rescanLibrary = () =>
  request<LibraryRescanResult>('/api/notes/library/rescan', {
    method: 'POST',
    timeoutMs: RESCAN_LIMIT_MS,
  });
