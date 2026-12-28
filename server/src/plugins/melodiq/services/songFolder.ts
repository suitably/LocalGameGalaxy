import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { serverConfig } from '../../../config';
import { writeFileAtomic } from '../../../utils/atomicWrite';
import { isInsideDir } from '../../../utils/helpers';
import { cleanUploadName, findScoreFiles, isScoreFileName } from '../../../utils/scoreFiles';
import { withKeyLock } from '../../../utils/keyedLock';
import { readParts } from './partSettings';
import { sourceField } from './songSource';
import { copySongId, ownsMetaId } from './songIds';
import { SONG_META_FILE, logUnusableMeta, readMetaFile } from './songMetaFile';
import type { ScorePartSettings, Song, SongSource } from '../../../core/types';

/**
 * A song folder is the only store for Melodiq and Melodiq Notes (#568): the karaoke `.txt` with
 * its mix, sheet music (MusicXML/MIDI) with `<score>.marks.json` bar marks, Notes' own recordings,
 * and `song.json` (title, artist, per-score labels, and the stable id of a song without `.txt`).
 */
export { SONG_META_FILE };
export const RECORDING_EXTENSIONS = [
  '.mp3',
  '.m4a',
  '.ogg',
  '.oga',
  '.opus',
  '.flac',
  '.wav',
  '.webm',
  '.aac',
];
export const VIDEO_EXTENSIONS = ['.mp4', '.webm', '.mkv', '.avi', '.mov', '.m4v'];
export const MAX_RECORDING_BYTES = 300 * 1024 * 1024;
const SONG_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_TEXT = 200;
const MAX_LABEL = 100;

export interface SongMeta {
  version: 1;
  /** Identity of the song; missing for a song with `.txt`, it is derived (`services/songIds.ts`). */
  id: string;
  title: string;
  artist: string;
  /** Album shown in the Melodiq library (#636); optional. */
  album?: string;
  /** Free text per score file, shown instead of the file name. */
  labels: Record<string, string>;
  /** Hidden and renamed parts per score file (#564). */
  parts: Record<string, ScorePartSettings>;
  source?: SongSource;
}

/** Update body of `PUT /api/songs/:id/meta`; fields left out stay as they are. */
export interface SongMetaInput {
  title?: string;
  artist?: string;
  /** Label per score file; an empty string removes the label. */
  labels?: Record<string, string>;
}

export interface SongRecordingFile {
  file: string;
  path: string;
  mtimeMs: number;
}

export type UploadKind = 'score' | 'recording';

export const newSongId = (): string => crypto.randomBytes(12).toString('hex');

function isRecordingFileName(name: string): boolean {
  const lower = name.toLowerCase();
  return !name.startsWith('.') && RECORDING_EXTENSIONS.some((e) => lower.endsWith(e));
}

/** Upload name for a song folder plus what it is; null when it is neither a score nor a recording. */
export function classifyUpload(original: string): { name: string; kind: UploadKind } | null {
  const name = cleanUploadName(original);
  if (!name) return null;
  if (isScoreFileName(name)) return { name, kind: 'score' };
  if (isRecordingFileName(name)) return { name, kind: 'recording' };
  return null;
}

/** Folder name for a new song: "Artist - Title" with unsafe characters replaced. */
export function songFolderName(title: string, artist: string): string {
  const label = artist ? `${artist} - ${title}` : title;
  return cleanUploadName(label.replace(/[/\\]/g, '_')).replace(/\.+$/, '') || 'Song';
}

/** Title and artist of a folder without `song.json`: "Artist - Title", else the whole name. */
export function metaFromFolderName(folderName: string): { title: string; artist: string } {
  const at = folderName.indexOf(' - ');
  if (at <= 0) return { title: folderName, artist: '' };
  return { artist: folderName.slice(0, at).trim(), title: folderName.slice(at + 3).trim() };
}

const text = (v: unknown, max = MAX_TEXT) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function parseLabels(raw: unknown): Record<string, string> | string {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'labels must be an object';
  const out: Record<string, string> = {};
  for (const [file, label] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof label !== 'string') return 'every label must be a string';
    out[path.basename(file)] = label.trim().slice(0, MAX_LABEL);
  }
  return out;
}

/** Checks a meta update body; returns the normalised input or an error message. */
export function parseSongMetaBody(body: unknown): SongMetaInput | string {
  if (!body || typeof body !== 'object') return 'Body must be a JSON object';
  const b = body as Record<string, unknown>;
  const input: SongMetaInput = {};
  if (b.title !== undefined) {
    input.title = text(b.title);
    if (!input.title) return 'title must not be empty';
  }
  if (b.artist !== undefined) input.artist = text(b.artist);
  if (b.labels !== undefined) {
    const labels = parseLabels(b.labels);
    if (typeof labels === 'string') return labels;
    input.labels = labels;
  }
  return input;
}

/**
 * The folder's `song.json`, or null when there is none. One that cannot be used throws
 * `UnusableSongMeta`, so no caller takes it for missing and writes a fresh one over it (#2262).
 */
export async function readSongMeta(folder: string): Promise<SongMeta | null> {
  const raw = await readMetaFile(folder);
  if (!raw) return null;
  const labels = parseLabels(raw.labels ?? {});
  return {
    version: 1,
    id: typeof raw.id === 'string' && SONG_ID_PATTERN.test(raw.id) ? raw.id : '',
    title: text(raw.title),
    artist: text(raw.artist),
    ...(text(raw.album) ? { album: text(raw.album) } : {}),
    labels: typeof labels === 'string' ? {} : labels,
    parts: readParts(raw.parts),
    ...sourceField(raw.source),
  };
}

/**
 * `song.json` for listing a song, never for writing it back: one that cannot be used is logged and
 * counts as holding only the id its text still shows, so favourites and playlists find the song.
 */
export async function readSongMetaForList(
  folder: string,
): Promise<{ meta: SongMeta | null; usable: boolean }> {
  try {
    return { meta: await readSongMeta(folder), usable: true };
  } catch (e: unknown) {
    const id = logUnusableMeta(e).storedId;
    const meta: SongMeta = { version: 1, id, title: '', artist: '', labels: {}, parts: {} };
    return { meta, usable: false };
  }
}

/**
 * The song's `song.json`, else what it would hold now (title, artist and the current id, which is
 * left out when the folder's first `.txt` would take it from this song).
 */
export async function songMetaOf(song: Song): Promise<SongMeta> {
  return (
    (await readSongMeta(song.folder)) ?? {
      version: 1,
      id: (await ownsMetaId(song)) ? song.id : '',
      title: song.title,
      artist: song.artist,
      labels: {},
      parts: {},
    }
  );
}

export async function writeSongMeta(folder: string, meta: SongMeta): Promise<void> {
  const labels = Object.fromEntries(Object.entries(meta.labels).filter(([, l]) => l));
  // atomic, so a concurrent reader (scan, refresh) never sees a half-written file and replaces it
  // with a fresh meta (LS-10)
  await writeFileAtomic(
    path.join(folder, SONG_META_FILE),
    JSON.stringify({ ...meta, labels, updatedAt: new Date().toISOString() }, null, 2),
  );
}

/** Applies an update to the stored meta (labels are merged; an empty label removes it). */
export function mergeSongMeta(current: SongMeta, input: SongMetaInput): SongMeta {
  const labels = { ...current.labels, ...(input.labels ?? {}) };
  for (const [file, label] of Object.entries(labels)) if (!label) delete labels[file];
  return {
    ...current,
    title: input.title ?? current.title,
    artist: input.artist ?? current.artist,
    labels,
  };
}

/** Audio files of a folder, sorted by name, except the ones in `exclude` (absolute paths). */
export async function findRecordingFiles(
  dir: string,
  dirFiles: string[],
  exclude: (string | null)[] = [],
): Promise<SongRecordingFile[]> {
  const skip = new Set(exclude.filter((p): p is string => !!p).map((p) => path.resolve(p)));
  const out: SongRecordingFile[] = [];
  for (const file of dirFiles.filter(isRecordingFileName).sort()) {
    const full = path.resolve(dir, file);
    if (skip.has(full)) continue;
    try {
      const stat = await fs.promises.stat(full);
      if (stat.isFile()) out.push({ file, path: full, mtimeMs: stat.mtimeMs });
    } catch {
      // vanished between readdir and stat
    }
  }
  return out;
}

/** Creates a new song folder without `.txt` (never reuses one) and writes its `song.json`. */
export async function createSongFolder(
  root: string,
  input: { title: string; artist: string; id?: string },
): Promise<{ folder: string; meta: SongMeta }> {
  await fs.promises.mkdir(root, { recursive: true });
  const base = songFolderName(input.title, input.artist);
  let name = base;
  for (let i = 2; fs.existsSync(path.join(root, name)); i++) name = `${base} (${i})`;
  const folder = path.join(root, name);
  await fs.promises.mkdir(folder);
  const meta: SongMeta = {
    version: 1,
    id: input.id ?? newSongId(),
    title: input.title,
    artist: input.artist,
    labels: {},
    parts: {},
  };
  await writeSongMeta(folder, meta);
  return { folder, meta };
}

/** The configured library directory a path lies in, if any. */
export function libraryFor(target: string): string | null {
  const resolved = path.resolve(target);
  return (
    (serverConfig.directories || []).find((d) => isInsideDir(resolved, path.resolve(d))) ?? null
  );
}

/**
 * A song folder without a karaoke `.txt` (#568): sheet music and/or `song.json`. Its id is stored
 * in `song.json`, so it survives renaming the folder; a folder without one gets it written now. A
 * `song.json` that cannot be used stays as it is: the song gets its folder's name and, when the
 * file shows no id, one made of the folder path, which is the same in every scan.
 */
export async function readScoreOnlySong(dir: string, dirFiles: string[]): Promise<Song | null> {
  const folderScores = await findScoreFiles(dir, dirFiles);
  const { meta: stored, usable } = await readSongMetaForList(dir);
  if (!stored && folderScores.length === 0) return null;
  let meta: SongMeta = stored ?? {
    version: 1,
    id: '',
    title: '',
    artist: '',
    labels: {},
    parts: {},
  };
  if (!stored || !usable) meta = { ...meta, ...metaFromFolderName(path.basename(dir)) };
  if (!usable && !meta.id) {
    meta = { ...meta, id: copySongId({ id: '', txtPath: '', folder: dir }) };
  }
  if (!meta.title) meta = { ...meta, title: path.basename(dir) };
  if (!meta.id) {
    meta = { ...meta, id: newSongId() };
    try {
      await writeSongMeta(dir, meta);
    } catch (e: unknown) {
      console.warn(
        `[Scanner] Could not write ${SONG_META_FILE} in ${dir}:`,
        e instanceof Error ? e.message : e,
      );
    }
  }
  const recordings = await findRecordingFiles(dir, dirFiles);
  return {
    id: meta.id,
    title: meta.title,
    artist: meta.artist,
    album: meta.album,
    bpm: 0,
    gap: 0,
    video: null,
    audio: null,
    originalAudio: null,
    instrumentalAudio: null,
    vocalsAudio: null,
    hasSeparation: false,
    cover: null,
    background: null,
    txtPath: '',
    txtContent: '',
    duration: 0,
    folder: dir,
    karaoke: false,
    folderScores,
    recordings,
    labels: meta.labels,
    partSettings: meta.parts,
    searchString: `${meta.title} ${meta.artist}`.toLowerCase(),
  };
}

/** Files that make a folder a song: a karaoke `.txt`, sheet music or `song.json` (#568). */
export const SONG_FOLDER_GLOBS = [
  '**/*.txt',
  `**/${SONG_META_FILE}`,
  '**/*.{mxl,musicxml,xml,mid,midi}',
];

/**
 * Library directory new song folders go to (a new song from Notes, a migrated Notes piece): the
 * download folder when it lies in a library directory, else the first library directory.
 */
export function songCreationRoot(): string | null {
  const download = serverConfig.downloadDir;
  if (download && libraryFor(download)) return download;
  return serverConfig.directories?.[0] ?? null;
}

/**
 * Serialises read-modify-write work on one song folder (`song.json` merges, picking a free file
 * name), so concurrent requests cannot lose each other's changes or overwrite a file.
 */
export const inSongFolder = <T>(folder: string, fn: () => Promise<T>): Promise<T> =>
  withKeyLock(`song-folder:${path.resolve(folder)}`, fn);
