import { songEndSec } from './songRange';
import { type Song } from '../db';
import { decodeText, parseUltraStarTxt, type UltraStarSong } from '../../../modules/music-score';
import { isInstrumentalName } from '../gameplay/logic/mediaTargets';
import { getYouTubeVideoId } from '../../../modules/youtube';
import { createCoverThumbnail } from './coverThumbnail';

/** Sources whose songs are read as files on this device. */
type LocalSongSource = 'local' | 'device';

export interface LocalSong extends Song {
  source: LocalSongSource;
  directoryHandle: FileSystemDirectoryHandle;
  txtHandle: FileSystemFileHandle;
  audioHandle: FileSystemFileHandle | null;
  videoHandle: FileSystemFileHandle | null;
  coverHandle: FileSystemFileHandle | null;
}

export interface ScanProgress {
  scannedFolders: number;
  scannedFiles: number;
  foundSongs: number;
  currentFolder?: string;
}

export type ScanProgressCallback = (progress: ScanProgress) => void;

const AUDIO_EXTENSIONS = ['.mp3', '.m4a', '.ogg', '.wav', '.flac', '.opus', '.webm', '.aac'];
const VIDEO_EXTENSIONS = ['.mp4', '.webm', '.mkv', '.avi', '.mov'];
const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

// Track created blob URLs to prevent memory leaks on rescan
const activeCoverBlobUrls = new Set<string>();

/**
 * Revokes all Blob URLs previously created for local covers.
 */
export function revokeLocalCoverUrls(): void {
  activeCoverBlobUrls.forEach((url) => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore revoke errors
    }
  });
  activeCoverBlobUrls.clear();
}

/**
 * Clean header value: removes surrounding quotes, trim, strip leading path separators
 */
function cleanHeaderFilename(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/^["']|["']$/g, '');
  if (!trimmed) return null;
  // Strip leading ./ or .\ or /
  return trimmed.replace(/^(\.\/|\.\\|\/|\\)+/, '');
}

/** One key for names that differ in letter case or in how an umlaut is written (macOS: two characters). */
const nameKey = (name: string): string => name.normalize('NFC').toLowerCase();

/**
 * Finds a file in the directory files map by exact name, case-insensitive name, or extension fallback
 * (none with an empty extension list: only the named file counts).
 */
function resolveFileHandle(
  files: Map<string, FileSystemFileHandle>,
  lowerFiles: Map<string, FileSystemFileHandle>,
  headerFilename: string | null,
  fallbackExtensions: string[],
): FileSystemFileHandle | null {
  if (headerFilename) {
    // 1. Exact match
    const exact = files.get(headerFilename);
    if (exact) return exact;

    // 2. Case-insensitive match
    const lower = lowerFiles.get(nameKey(headerFilename));
    if (lower) return lower;

    // 3. Basename match without leading directory components
    const baseName = headerFilename.split(/[/\\]/).pop() || '';
    if (baseName) {
      const baseExact = files.get(baseName);
      if (baseExact) return baseExact;
      const baseLower = lowerFiles.get(nameKey(baseName));
      if (baseLower) return baseLower;
    }
  }

  // 4. Fallback: first file matching any of the candidate extensions
  for (const [name, handle] of files) {
    const lowerName = name.toLowerCase();
    if (fallbackExtensions.some((ext) => lowerName.endsWith(ext))) {
      return handle;
    }
  }

  return null;
}

/** The file a song names as its recording, in `#MP3` or in `#AUDIO`. */
function namedRecording(
  files: Map<string, FileSystemFileHandle>,
  lowerFiles: Map<string, FileSystemFileHandle>,
  { headers }: UltraStarSong,
): FileSystemFileHandle | null {
  const find = (raw?: string) => resolveFileHandle(files, lowerFiles, cleanHeaderFilename(raw), []);
  return find(headers['MP3']) ?? find(headers['AUDIO']);
}

/**
 * The recording of a song whose `#MP3` / `#AUDIO` file is not there: the folder's only audio file.
 * With several it stays open which one belongs to the song, and another song must not play (#2605);
 * nor must the only one when another song of the folder names it (`recordings`).
 */
function onlyAudioFile(
  files: Map<string, FileSystemFileHandle>,
  recordings: Array<FileSystemFileHandle | null>,
  vocals: FileSystemFileHandle | null,
  otherRoles: Array<FileSystemFileHandle | null>,
): FileSystemFileHandle | null {
  const audio = [...files.values()].filter(
    (handle) =>
      handle !== vocals && AUDIO_EXTENSIONS.some((ext) => handle.name.toLowerCase().endsWith(ext)),
  );
  // A video or an instrumental of the song counts only when there is nothing else
  const candidates = audio.length > 1 ? audio.filter((h) => !otherRoles.includes(h)) : audio;
  return candidates.length === 1 && !recordings.includes(candidates[0]) ? candidates[0] : null;
}

/**
 * Calculates estimated song duration in seconds from parsed UltraStar data.
 */
function estimateDuration(parsed: UltraStarSong): number {
  if (parsed.headers['DURATION']) {
    const rawDur = parseFloat(parsed.headers['DURATION'].replace(',', '.'));
    if (!isNaN(rawDur) && rawDur > 0) {
      return Math.ceil(rawDur);
    }
  }
  const endSec = songEndSec(parsed.headers);
  if (endSec !== null) return Math.ceil(endSec);

  let maxBeat = 0;
  for (const track of parsed.tracks) {
    for (const note of track.notes) {
      const endBeat = note.start + note.duration;
      if (endBeat > maxBeat) {
        maxBeat = endBeat;
      }
    }
  }

  if (maxBeat > 0 && parsed.bpm > 0) {
    const totalMs = (maxBeat / parsed.bpm) * (60_000 / 4) + (parsed.gap || 0);
    return Math.max(0, Math.ceil(totalMs / 1000));
  }

  return 0;
}

export interface LocalCover {
  url?: string;
  thumbnail?: string;
}

interface ScanOptions {
  /** The songs' `source` and the prefix of their ids. */
  source?: LocalSongSource;
  /** Gives the cover's address and thumbnail; without it a Blob URL, revoked by the next scan. */
  readCover?: (handle: FileSystemFileHandle) => Promise<LocalCover>;
  /** Ends the scan before its next folder or song; it then rejects with the signal's reason. */
  signal?: AbortSignal;
}

async function coverAsBlobUrl(
  handle: FileSystemFileHandle,
  signal?: AbortSignal,
): Promise<LocalCover> {
  const file = await handle.getFile();
  // The next scan has already revoked the addresses: one added now would stay in memory
  if (signal?.aborted) return {};
  const url = URL.createObjectURL(file);
  activeCoverBlobUrls.add(url);
  return { url, thumbnail: await createCoverThumbnail(file) };
}

/**
 * Recursively scans a FileSystemDirectoryHandle for UltraStar songs.
 */
export async function scanLocalDirectory(
  dirHandle: FileSystemDirectoryHandle,
  onProgress?: ScanProgressCallback,
  { source = 'local', readCover, signal }: ScanOptions = {},
): Promise<LocalSong[]> {
  if (!readCover) revokeLocalCoverUrls();

  const results: LocalSong[] = [];
  const progress: ScanProgress = {
    scannedFolders: 0,
    scannedFiles: 0,
    foundSongs: 0,
  };

  async function traverse(
    currentDir: FileSystemDirectoryHandle,
    currentPath: string,
  ): Promise<void> {
    signal?.throwIfAborted();
    progress.scannedFolders++;
    progress.currentFolder = currentPath || currentDir.name;
    onProgress?.({ ...progress });

    const files = new Map<string, FileSystemFileHandle>();
    const lowerFiles = new Map<string, FileSystemFileHandle>();
    const subDirs: Array<{ name: string; handle: FileSystemDirectoryHandle }> = [];

    for await (const [name, handle] of currentDir.entries()) {
      if (name.startsWith('.') || name.startsWith('$')) continue; // Skip hidden / system files

      if (handle.kind === 'directory') {
        subDirs.push({ name, handle: handle as FileSystemDirectoryHandle });
      } else if (handle.kind === 'file') {
        progress.scannedFiles++;
        files.set(name, handle as FileSystemFileHandle);
        lowerFiles.set(nameKey(name), handle as FileSystemFileHandle);
      }
    }

    // Read the song texts first: which recording is free depends on all of them
    const songTexts: Array<{
      fileName: string;
      fileHandle: FileSystemFileHandle;
      text: string;
      parsed: UltraStarSong;
    }> = [];
    for (const [fileName, fileHandle] of files) {
      if (!fileName.toLowerCase().endsWith('.txt')) continue;
      signal?.throwIfAborted();

      try {
        const file = await fileHandle.getFile();
        const text = decodeText(new Uint8Array(await file.arrayBuffer()));

        // Check if it looks like an UltraStar file
        if (
          !text.includes('#TITLE:') ||
          (!text.includes('#BPM:') && !text.includes('#MP3:') && !text.includes('#AUDIO:'))
        ) {
          continue;
        }

        songTexts.push({ fileName, fileHandle, text, parsed: parseUltraStarTxt(text) });
      } catch (e) {
        console.warn(`[LocalLibrary] Failed to parse UltraStar file ${fileName}:`, e);
      }
    }
    const recordings = songTexts.map(({ parsed }) => namedRecording(files, lowerFiles, parsed));

    for (const [index, { fileName, fileHandle, text, parsed }] of songTexts.entries()) {
      signal?.throwIfAborted();

      try {
        const title = parsed.headers['TITLE'] || fileName.replace(/\.txt$/i, '');
        const artist = parsed.headers['ARTIST'] || 'Unknown Artist';

        const rawMp3 = cleanHeaderFilename(parsed.headers['MP3'] || parsed.headers['AUDIO']);
        const rawVideo = cleanHeaderFilename(parsed.headers['VIDEO']);
        const rawCover = cleanHeaderFilename(
          parsed.headers['COVER'] || parsed.headers['BACKGROUND'],
        );
        const rawVocals = cleanHeaderFilename(parsed.headers['VOCALS']);
        const rawInstrumental = cleanHeaderFilename(parsed.headers['INSTRUMENTAL']);

        const coverHandle = resolveFileHandle(files, lowerFiles, rawCover, IMAGE_EXTENSIONS);
        // No extension fallback for stems: another audio file is not the vocals (#1507)
        const instrumentalHandle = resolveFileHandle(files, lowerFiles, rawInstrumental, []);
        const namedVocals = resolveFileHandle(files, lowerFiles, rawVocals, []);
        const audioHandle = rawMp3
          ? (recordings[index] ??
            onlyAudioFile(files, recordings, namedVocals, [
              instrumentalHandle,
              resolveFileHandle(files, lowerFiles, rawVideo, []),
            ]))
          : resolveFileHandle(files, lowerFiles, null, AUDIO_EXTENSIONS);
        // Without the named instrumental the vocals would play on top of the full mix
        const lacksInstrumental =
          rawInstrumental && !instrumentalHandle && !isInstrumentalName(audioHandle?.name ?? '');
        const vocalsHandle = lacksInstrumental ? null : namedVocals;

        // Handle video: check if header is YouTube or a local file
        let videoTarget: string | FileSystemFileHandle | undefined;
        let videoHandle: FileSystemFileHandle | null = null;

        if (rawVideo) {
          const ytId = getYouTubeVideoId(rawVideo);
          if (ytId) {
            videoTarget = `https://www.youtube.com/watch?v=${ytId}`;
          } else {
            videoHandle = resolveFileHandle(files, lowerFiles, rawVideo, VIDEO_EXTENSIONS);
            if (videoHandle) videoTarget = videoHandle;
          }
        } else {
          // Fallback to video file if present
          videoHandle = resolveFileHandle(files, lowerFiles, null, VIDEO_EXTENSIONS);
          if (videoHandle) videoTarget = videoHandle;
        }

        let cover: LocalCover = {};
        if (coverHandle) {
          try {
            cover = await (readCover
              ? readCover(coverHandle)
              : coverAsBlobUrl(coverHandle, signal));
          } catch (e) {
            console.warn('[LocalLibrary] Failed to create cover URL:', e);
          }
        }

        const duration = estimateDuration(parsed);
        const relativeSongPath = currentPath ? `${currentPath}/${fileName}` : fileName;
        const songId = `${source}:${relativeSongPath}`;
        const year = parsed.headers['YEAR'] || parsed.headers['DATE'];

        const song: LocalSong = {
          id: songId,
          source,
          title,
          artist,
          year,
          genre: parsed.headers['GENRE'],
          language: parsed.headers['LANGUAGE'],
          edition: parsed.headers['EDITION'],
          album: parsed.headers['ALBUM'],
          duration,
          audio: audioHandle || undefined,
          originalAudio: audioHandle || undefined,
          instrumentalAudio: instrumentalHandle || undefined,
          vocalsAudio: vocalsHandle || undefined,
          hasSeparation: Boolean(vocalsHandle || instrumentalHandle),
          video: videoTarget,
          cover: cover.url,
          coverThumbnail: cover.thumbnail,
          hasCover: Boolean(cover.url || cover.thumbnail),
          hasVideo: Boolean(videoTarget),
          dirPath: currentPath || currentDir.name,
          txtContent: text,
          directoryHandle: currentDir,
          txtHandle: fileHandle,
          audioHandle,
          videoHandle,
          coverHandle,
        };

        results.push(song);
        progress.foundSongs = results.length;
        if (!signal?.aborted) onProgress?.({ ...progress });
      } catch (e) {
        console.warn(`[LocalLibrary] Failed to parse UltraStar file ${fileName}:`, e);
      }
    }

    // Recurse into subdirectories
    for (const subDir of subDirs) {
      const nextPath = currentPath ? `${currentPath}/${subDir.name}` : subDir.name;
      await traverse(subDir.handle, nextPath);
    }
  }

  await traverse(dirHandle, '');
  signal?.throwIfAborted();
  return results;
}
