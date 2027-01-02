import { isUtf8 } from 'node:buffer';
import fs from 'node:fs';
import { insideFolder } from './insideFolder';
import path from 'node:path';
import fg from 'fast-glob';
import { serverConfig } from '../../../config';
import type { Song, SongScore } from '../../../core/types';
import { createLibraryScan } from '../../../utils/libraryScan';
import { mapParallel } from '../../../utils/mapParallel';
import { findScoreFiles } from '../../../utils/scoreFiles';
import {
  SONG_FOLDER_GLOBS,
  findRecordingFiles,
  inSongFolder,
  libraryFor,
  readScoreOnlySong,
  readSongMetaForList,
} from './songFolder';
import { audioDurations } from './audioDurations';
import { readFolderAudio, withoutAudioOfOthers, type FolderAudio } from './folderAudio';
import { clearMetaId, dedupeSongIds, replaceLegacyMetaId, storedSongId } from './songMetaId';
import { hadSongId, keepIdDistinct, songIdsOf } from './songIds';
import { decodeSongTxt } from './songTxtEncoding';
import { readMediaVersions } from './mediaVersions';
import { migrateLibrarySongIds } from './songLibrary';
import { extractYouTubeId } from './ultrastarTxt';
import { readSeparationFailure } from './separationFailure';

/** Song folders read at the same time: a scan mostly waits for the disk (#1449). */
const PARALLEL_FOLDERS = 8;

let SONG_CACHE: Song[] = [];

export const getSongCache = (): Song[] => SONG_CACHE;

const changeListeners = new Set<() => void>();

/**
 * Called after songs were added or read again, however they arrived: a scan, or one folder or file.
 * A removed song is not announced. The listener looks in `getSongCache` for what is new to it.
 */
export function onLibraryChanged(listener: () => void): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

const announceChange = () => {
  for (const listener of changeListeners) listener();
};

/**
 * Parses a single UltraStar .txt file into a song object. `folderAudio` saves reading the other
 * `.txt` files of the folder again for each of them.
 */
export async function parseSongFile(
  txtPath: string,
  libraryPath?: string,
  folderAudio?: FolderAudio,
): Promise<Song | null> {
  try {
    await fs.promises.access(txtPath);
  } catch {
    return null;
  }
  const dir = path.dirname(txtPath);

  const effectiveLibraryPath = libraryPath || libraryFor(txtPath) || dir;

  let relativePath = path.relative(effectiveLibraryPath, dir);
  if (relativePath === '') relativePath = '.';

  const bytes = await fs.promises.readFile(txtPath).catch(() => null);
  if (!bytes) return null;
  const content = decodeSongTxt(bytes);
  const headers: Record<string, string> = {};

  content.split('\n').forEach((line) => {
    const trimmedLine = line.trim();
    if (trimmedLine.startsWith('#')) {
      const parts = trimmedLine.substring(1).split(':');
      if (parts.length >= 2) {
        const key = parts[0].trim().toUpperCase();
        const value = parts.slice(1).join(':').trim();
        headers[key] = value;
      }
    }
  });

  if (!headers['TITLE'] || !headers['ARTIST']) {
    return null;
  }

  const getServeUrl = async (filename?: string | null): Promise<string | null> => {
    if (!filename) return null;
    const cleanFilename = filename.trim().replace(/^["']|["']$/g, '');
    if (!cleanFilename) return null;
    if (cleanFilename.startsWith('http://') || cleanFilename.startsWith('https://')) {
      return cleanFilename;
    }
    const ytId = extractYouTubeId(cleanFilename);
    if (ytId) {
      return `https://www.youtube.com/watch?v=${ytId}`;
    }
    const floatPath = insideFolder(dir, cleanFilename);
    if (!floatPath) return null;
    try {
      await fs.promises.access(floatPath);
      return floatPath;
    } catch {
      return null;
    }
  };

  const [
    audioPath,
    instrumentalHeaderPath,
    vocalsHeaderPath,
    originalAudioHeaderPath,
    videoPath,
    coverPath,
    backgroundPath,
  ] = await Promise.all([
    getServeUrl(headers['MP3'] || headers['AUDIO']),
    getServeUrl(headers['INSTRUMENTAL']),
    getServeUrl(headers['VOCALS']),
    getServeUrl(headers['ORIGINAL'] || headers['ORIGINALAUDIO']),
    getServeUrl(headers['VIDEO']),
    getServeUrl(headers['COVER']),
    getServeUrl(headers['BACKGROUND']),
  ]);
  let instrumentalPath = instrumentalHeaderPath;
  let vocalsPath = vocalsHeaderPath;
  let originalAudioPath = originalAudioHeaderPath;

  if (
    !instrumentalPath &&
    audioPath &&
    (headers['MP3'] || '').toLowerCase().includes('instrumental')
  ) {
    instrumentalPath = audioPath;
  }

  let folderScores: SongScore[] = [];
  let dirFiles: string[] = [];
  // the files that can be this song's: only these are found by name (#1310)
  let songFiles: string[] = [];
  try {
    dirFiles = await fs.promises.readdir(dir);
    songFiles = withoutAudioOfOthers(
      dir,
      dirFiles,
      path.basename(txtPath),
      folderAudio ?? (await readFolderAudio(dir, dirFiles)),
    );
    folderScores = await findScoreFiles(dir, dirFiles);
    // an empty header says that the song has no stems (`replacedStems.ts`)
    if (!vocalsPath && headers['VOCALS'] !== '') {
      const vFile = songFiles.find(
        (f) => f.toLowerCase().endsWith('.mp3') && f.toLowerCase().includes('vocals'),
      );
      if (vFile) vocalsPath = path.resolve(dir, vFile);
    }
    if (!instrumentalPath && headers['INSTRUMENTAL'] !== '') {
      const iFile = songFiles.find(
        (f) => f.toLowerCase().endsWith('.mp3') && f.toLowerCase().includes('instrumental'),
      );
      if (iFile) instrumentalPath = path.resolve(dir, iFile);
    }
    if (!originalAudioPath) {
      const mixIsFile = !!audioPath && path.isAbsolute(audioPath);
      // a mix without the lead vocals, also as other tools name it (`no_vocals`, `(Karaoke)`)
      const mixIsInstrumental =
        audioPath === instrumentalPath ||
        /instrumental|vocals|karaoke/i.test(path.basename(audioPath ?? ''));
      if ((vocalsPath || instrumentalPath) && (!mixIsFile || mixIsInstrumental)) {
        const oFile = songFiles.find((f) => {
          const lower = f.toLowerCase();
          const isAudio =
            lower.endsWith('.mp3') ||
            lower.endsWith('.m4a') ||
            lower.endsWith('.ogg') ||
            lower.endsWith('.flac') ||
            lower.endsWith('.wav');
          return (
            isAudio &&
            !lower.includes('instrumental') &&
            !lower.includes('vocals') &&
            path.resolve(dir, f) !== audioPath
          );
        });
        if (oFile) originalAudioPath = path.resolve(dir, oFile);
      } else {
        originalAudioPath = audioPath;
      }
    }
  } catch {
    // Ignore directory read error
  }

  if (!originalAudioPath && audioPath) {
    originalAudioPath = audioPath;
  }

  const hasSeparation = !!(vocalsPath && (instrumentalPath || audioPath));
  // the mix and its stems are the song's audio; any other audio is an extra recording (Notes),
  // except that of other songs in the folder
  const recordings = await findRecordingFiles(dir, songFiles, [
    audioPath,
    originalAudioPath,
    instrumentalPath,
    vocalsPath,
    videoPath,
  ]);
  const { meta } = await readSongMetaForList(dir);
  const separationFailure = hasSeparation ? undefined : await readSeparationFailure(dir, dirFiles);

  // DURATION CALCULATION
  const durationAudioTarget = originalAudioPath || audioPath || instrumentalPath;
  let duration = durationAudioTarget ? await audioDurations.read(durationAudioTarget) : 0;

  // Fallback duration
  if (!duration && headers['END']) duration = parseFloat(headers['END']) / 1000;

  const mediaVersions = await readMediaVersions([
    videoPath,
    audioPath,
    originalAudioPath,
    instrumentalPath,
    vocalsPath,
    coverPath,
    backgroundPath,
  ]);

  return {
    ...songIdsOf(
      {
        title: headers['TITLE'],
        artist: headers['ARTIST'],
        folder: relativePath,
        txtFile: path.basename(txtPath),
        isUtf8: isUtf8(bytes),
      },
      storedSongId(meta, dirFiles, txtPath),
    ),
    title: headers['TITLE'],
    artist: headers['ARTIST'],
    bpm: parseFloat(headers['BPM']?.replace(',', '.') || '0'),
    gap: parseFloat(headers['GAP']?.replace(',', '.') || '0'),
    edition: headers['EDITION'],
    album: headers['ALBUM'] || meta?.album || undefined,
    genre: headers['GENRE'],
    language: headers['LANGUAGE'],
    year: headers['YEAR'],
    video: videoPath,
    audio: audioPath,
    originalAudio: originalAudioPath,
    instrumentalAudio: instrumentalPath,
    vocalsAudio: vocalsPath,
    hasSeparation,
    ...(separationFailure ? { separationFailure } : {}),
    cover: coverPath,
    background: backgroundPath,
    mediaVersions,
    txtPath,
    txtContent: content,
    duration,
    folder: dir,
    karaoke: true,
    folderScores,
    recordings,
    labels: meta?.labels ?? {},
    partSettings: meta?.parts ?? {},
    ...(meta?.source ? { source: meta.source } : {}),
    searchString: ['TITLE', 'ARTIST', 'GENRE', 'LANGUAGE'].map((h) => headers[h] ?? '').join(' '),
  };
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * A `.txt` added before the one that had the `song.json` id (`Song [DUET].txt` before `Song.txt`)
 * would take that id: it stays with its song, and the first `.txt` gets its own.
 */
async function returnTakenId(songs: Song[], library?: string): Promise<void> {
  const [first, ...later] = songs;
  if (!first || !later.some((s) => s.id === first.id || hadSongId(s, first.id))) return;
  try {
    await inSongFolder(first.folder, () => clearMetaId(first.folder, first.id));
    songs[0] = (await parseSongFile(first.txtPath, library)) ?? first;
  } catch (e: unknown) {
    console.warn(`[Scanner] Could not update song.json in ${first.folder}:`, errorText(e));
  }
}

/**
 * The songs of one folder: one per valid karaoke `.txt`; without one, a song of its sheet music
 * and `song.json`, unless the folder is a library root (loose files there are not a song).
 */
async function readSongFolder(dir: string, libraryPath?: string): Promise<Song[]> {
  const dirFiles = await fs.promises.readdir(dir).catch(() => null);
  if (!dirFiles) return [];
  const library = libraryPath ?? libraryFor(dir) ?? undefined;
  const folderAudio = await readFolderAudio(dir, dirFiles);
  const songs: Song[] = [];
  for (const txt of dirFiles.filter((f) => f.toLowerCase().endsWith('.txt')).sort()) {
    try {
      const song = await parseSongFile(path.join(dir, txt), library, folderAudio);
      if (song) songs.push(song);
    } catch {
      // Ignore individual song parse error
    }
  }
  await returnTakenId(songs, library);
  if (songs.length > 0) return songs;
  if (library && path.resolve(library) === path.resolve(dir)) return [];
  const song = await readScoreOnlySong(dir, dirFiles);
  return song ? [song] : [];
}

/** Re-reads one song folder into the cache (after an upload, a new song or a migration). */
export async function refreshSongFolder(dir: string): Promise<Song[]> {
  const folder = path.resolve(dir);
  const songs = await readSongFolder(folder);
  const rest = SONG_CACHE.filter((s) => path.resolve(s.folder) !== folder);
  for (const song of songs) keepIdDistinct(song, rest);
  SONG_CACHE = [...rest, ...songs];
  scan.noteChange(folder);
  announceChange();
  return songs;
}

/** Takes a deleted song out of the cache; by path, as a scan may have replaced the object. */
export function removeSongFromCache(song: Song): void {
  const folder = path.resolve(song.folder);
  SONG_CACHE = SONG_CACHE.filter(
    (s) => s.txtPath !== song.txtPath || path.resolve(s.folder) !== folder,
  );
  scan.noteChange(folder);
}

/**
 * Instantly indexes or updates a single song in SONG_CACHE without waiting for a full scan.
 * A folder that just got its `.txt` stops being a song without one.
 */
export async function addOrUpdateSongInCache(txtPath: string): Promise<Song | null> {
  try {
    const song = await parseSongFile(txtPath);
    if (!song) return null;
    keepIdDistinct(song, SONG_CACHE);
    SONG_CACHE = SONG_CACHE.filter(
      (s) =>
        s.id !== song.id &&
        s.txtPath !== song.txtPath &&
        !(!s.karaoke && path.resolve(s.folder) === path.resolve(song.folder)),
    );
    SONG_CACHE.push(song);
    scan.noteChange(path.resolve(song.folder));
    announceChange();
    console.log(
      `[Scanner] Instantly indexed song: ${song.artist} - ${song.title} (${SONG_CACHE.length} songs in cache)`,
    );
    return song;
  } catch (e: unknown) {
    console.warn(`[Scanner] Failed to index single song for ${txtPath}:`, errorText(e));
    return null;
  }
}

/** Reads every song folder of the library directories; ids are unique in the result. */
async function readLibrary(): Promise<Song[]> {
  const directories = Array.isArray(serverConfig.directories) ? serverConfig.directories : [];
  console.log(`[Scanner] Starting scan of ${directories.length} directories...`);
  const startTime = Date.now();
  const songs: Song[] = [];
  const seenFolders = new Set<string>();
  const emptyLibraries: string[] = [];
  audioDurations.startScan();

  for (const libraryPath of directories) {
    let isEmpty = true;
    try {
      const files = await fg(SONG_FOLDER_GLOBS, {
        cwd: libraryPath,
        absolute: true,
        ignore: ['**/node_modules/**', '**/.*'],
        onlyFiles: true,
        caseSensitiveMatch: false,
      });
      isEmpty = files.length === 0;
      // a library directory inside another one: each song is listed once
      const folders = [...new Set(files.map((f) => path.resolve(path.dirname(f))))]
        .filter((folder) => !seenFolders.has(folder))
        .sort();
      for (const folder of folders) seenFolders.add(folder);
      const found = await mapParallel(folders, PARALLEL_FOLDERS, (folder) =>
        readSongFolder(folder, libraryPath).catch((e: unknown) => {
          console.warn(`[Scanner] Failed to read ${folder}:`, errorText(e));
          return [];
        }),
      );
      songs.push(...found.flat());
    } catch (e: unknown) {
      console.warn(`[Scanner] Failed to scan ${libraryPath}:`, errorText(e));
    }
    if (isEmpty) emptyLibraries.push(libraryPath);
  }

  if (songs.length === 0) {
    console.warn('[Scanner] No songs found in any of the directories.');
    if (directories.length > 0) {
      console.log(`[Scanner] Checked directories: ${directories.join(', ')}`);
    } else {
      console.warn('[Scanner] No directories configured.');
    }
  }

  await mapParallel(songs, PARALLEL_FOLDERS, replaceLegacyMetaId);
  await dedupeSongIds(songs);
  await audioDurations.endScan(emptyLibraries);
  console.log(`[Scanner] Read ${songs.length} songs in ${(Date.now() - startTime) / 1000}s.`);
  return songs;
}

/** `songs` with these folders read again: they changed after the scan may have read them (#1298). */
async function rereadFolders(songs: Song[], folders: string[]): Promise<Song[]> {
  const fresh: Song[] = [];
  for (const folder of folders) {
    const library = libraryFor(folder);
    if (library) fresh.push(...(await readSongFolder(folder, library)));
  }
  for (const song of fresh) await replaceLegacyMetaId(song);
  const all = [...songs.filter((s) => !folders.includes(path.resolve(s.folder))), ...fresh];
  await dedupeSongIds(all);
  return all;
}

const scan = createLibraryScan<Song>({
  name: 'Scanner',
  read: readLibrary,
  reread: rereadFolders,
  commit: (songs) => {
    SONG_CACHE = songs;
    try {
      migrateLibrarySongIds(songs);
    } catch (e: unknown) {
      console.warn('[Scanner] Could not update song ids in the song library:', errorText(e));
    }
    console.log(`[Scanner] Finished. Cached ${songs.length} songs.`);
    announceChange();
  },
});

/** Whether a scan runs and how many songs are known, as `/api/status` answers it. */
export const getScanState = () => ({ scanning: isScanning(), count: getSongCache().length });

export const isScanning = scan.isScanning;

/** Scans the whole library; a failure is logged and keeps the current songs. */
export const scanSongs = scan.runLogged;

let initialScanPromise: Promise<void> | null = null;

/** The first library scan, started once; plugins that need the song cache wait for it. */
export const initialScan = (): Promise<void> => (initialScanPromise ??= scan.run());
