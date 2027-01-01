import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { serverConfig } from '../../config';
import type { Song, TabletopGameEntry } from '../../core/types';
import { resolveSecurePath } from '../../utils/helpers';
import { withKeyLock } from '../../utils/keyedLock';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { getSongCache, initialScan } from '../../plugins/melodiq/services/scanner';
import { isLibraryRoot, songArchiveEntries } from '../../plugins/melodiq/services/songArchive';
import { hashFile } from './hash';
import { lyricsOf, type ShareLyrics } from './lyrics';
import { songMetaOf, type ShareSongMeta } from './remote/songMeta';
import { getGameCache } from '../../plugins/tabletop/services/scanner';
import { withoutMediaKeys } from '../../plugins/tabletop/services/mediaAddresses';

export type ShareItemKind = 'song' | 'tabletop';

export const isShareItemKind = (value: string): value is ShareItemKind =>
  value === 'song' || value === 'tabletop';

/** One file of a shared item; `name` is relative to the item's folder, with forward slashes. */
interface ShareFile {
  name: string;
  size: number;
  mtimeMs: number;
}

export interface ShareFileWithHash extends ShareFile {
  /** SHA-256 of the file content, hex. */
  sha256: string;
}

/** A library item in the manifest: enough to choose it and to see how large it is. */
export interface ShareItem {
  kind: ShareItemKind;
  id: string;
  title: string;
  /** Song artist or tabletop game author. */
  creator: string | null;
  /** Folder name on the sharing server, a suggestion for the copy. */
  folder: string;
  files: number;
  bytes: number;
  /** A song with separated vocals and instrumental; left out otherwise. */
  stems?: true;
  /** Songs only: what another host needs to list and play it without copying it. */
  song?: ShareSongMeta;
  /** Songs with notes only: lets another host offer to take the lyrics. */
  lyrics?: ShareLyrics;
}

export interface ShareItemDetail extends Omit<ShareItem, 'files' | 'lyrics'> {
  /** SHA-256 over the sorted `name`/`sha256` pairs: equal when two copies have the same content. */
  hash: string;
  files: ShareFileWithHash[];
}

interface LocalFile extends ShareFile {
  path: string;
  /** What is shared instead of the file on disk; `size` is that of this text. */
  content?: Buffer;
}

interface LocalItem {
  item: Omit<ShareItem, 'files' | 'bytes'>;
  files: LocalFile[];
}

const statFile = async (file: string, name: string): Promise<LocalFile | null> => {
  try {
    // lstat: a symbolic link is never followed out of the library
    const stat = await fs.promises.lstat(file);
    return stat.isFile() ? { name, path: file, size: stat.size, mtimeMs: stat.mtimeMs } : null;
  } catch {
    return null;
  }
};

/** Regular files below `dir` (no hidden files, no links), named relative to `dir`. */
async function folderFiles(dir: string, prefix = ''): Promise<LocalFile[]> {
  const base = path.basename(dir);
  const entries = await songArchiveEntries(dir);
  return entries.map((e) => ({
    name: prefix + e.name.slice(base.length + 1),
    path: e.path,
    size: e.size,
    mtimeMs: e.mtime.getTime(),
  }));
}

/**
 * A song's files: its whole folder, or, for a loose song in a library root, only the files the
 * song itself names (the folder is the library).
 */
async function songFiles(song: Song): Promise<LocalFile[]> {
  if (!isLibraryRoot(song.folder)) return folderFiles(song.folder);
  const named = [
    song.txtPath,
    song.audio,
    song.video,
    song.cover,
    song.background,
    song.originalAudio,
    song.instrumentalAudio,
    song.vocalsAudio,
  ].filter((p): p is string => typeof p === 'string' && path.isAbsolute(p));
  const inFolder = [...new Set(named)].filter(
    (p) => path.dirname(path.resolve(p)) === path.resolve(song.folder),
  );
  const files = await Promise.all(inFolder.map((p) => statFile(p, path.basename(p))));
  return files.filter((f): f is LocalFile => f !== null);
}

const versionKey = (file: LocalFile): string => `${file.path}\0${file.size}\0${file.mtimeMs}`;

/** Definition files known to hold no key, so that not every request reads them again. */
const withoutKeys = new Set<string>();

/** A definition saved by an older app may hold somebody's API key: it is shared without it (#2291). */
async function shareableDefinition(file: LocalFile): Promise<LocalFile> {
  const key = versionKey(file);
  if (withoutKeys.has(key)) return file;
  const text = await fs.promises.readFile(file.path, 'utf-8');
  const clean = withoutMediaKeys(text);
  if (clean === text) {
    withoutKeys.add(key);
    return file;
  }
  const content = Buffer.from(clean);
  return { ...file, content, size: content.length };
}

/** A game's definition file plus its `assets/` folder. */
async function gameFiles(game: TabletopGameEntry): Promise<LocalFile[]> {
  if (!resolveSecurePath(game.jsonPath, serverConfig.tabletopDirectories)) return [];
  const definition = await statFile(game.jsonPath, path.basename(game.jsonPath));
  if (!definition) return [];
  const assets = game.assetsDir ? await folderFiles(game.assetsDir, 'assets/') : [];
  return [await shareableDefinition(definition), ...assets];
}

/**
 * Tabletop games that may leave this server: third-party content (`private`, TTS plan D4:
 * "only on that companion") is never shared.
 */
const shareableGames = (): TabletopGameEntry[] => getGameCache().filter((g) => !g.private);

const songItem = (song: Song): LocalItem['item'] => ({
  kind: 'song',
  id: song.id,
  title: song.title,
  creator: song.artist || null,
  folder: isLibraryRoot(song.folder) ? '' : path.basename(song.folder),
  ...(song.karaoke && song.hasSeparation ? { stems: true as const } : {}),
});

const gameItem = (game: TabletopGameEntry): LocalItem['item'] => ({
  kind: 'tabletop',
  id: game.id,
  title: game.name,
  creator: game.author ?? null,
  folder: path.basename(path.dirname(game.jsonPath)),
});

async function localItem(kind: ShareItemKind, id: string): Promise<LocalItem | null> {
  if (kind === 'song') {
    const song = getSongCache().find((s) => s.id === id);
    return song ? { item: songItem(song), files: await songFiles(song) } : null;
  }
  const game = shareableGames().find((g) => g.id === id);
  return game ? { item: gameItem(game), files: await gameFiles(game) } : null;
}

const summarize = ({ item, files }: LocalItem): ShareItem => ({
  ...item,
  files: files.length,
  bytes: files.reduce((sum, f) => sum + f.size, 0),
});

/** Every shareable item with its file count and size; items without readable files are left out. */
export async function buildManifest(): Promise<ShareItem[]> {
  // a server that just started still reads its library: half a list would pass as the whole one
  await initialScan();
  const items: ShareItem[] = [];
  const add = async (item: LocalItem['item'], files: () => Promise<LocalFile[]>, song?: Song) => {
    try {
      const list = await files();
      const summary = summarize({ item, files: list });
      const meta = song && songMetaOf(song, list);
      const txt = song && list.find((f) => f.path === song.txtPath);
      const lyrics = txt && lyricsOf(song.txtContent, txt.mtimeMs);
      if (summary.files > 0) {
        items.push({ ...summary, ...(meta ? { song: meta } : {}), ...(lyrics ? { lyrics } : {}) });
      }
    } catch {
      // a folder that vanished since the last scan is not offered
    }
  };
  for (const song of getSongCache()) await add(songItem(song), () => songFiles(song), song);
  for (const game of shareableGames()) await add(gameItem(game), () => gameFiles(game));
  return items;
}

/** Hashes by path, size and modification time, so an unchanged file is read once per process. */
const hashCache = new Map<string, string>();
const MAX_CACHED_HASHES = 50_000;

async function sha256Of(file: LocalFile): Promise<string> {
  if (file.content) return crypto.createHash('sha256').update(file.content).digest('hex');
  const key = versionKey(file);
  const cached = hashCache.get(key);
  if (cached) return cached;
  const digest = await hashFile(file.path);
  if (hashCache.size >= MAX_CACHED_HASHES) hashCache.clear();
  hashCache.set(key, digest);
  return digest;
}

/** The content hash of an item from its files' names and hashes (order-independent). */
function itemHash(files: Pick<ShareFileWithHash, 'name' | 'sha256'>[]): string {
  const hash = crypto.createHash('sha256');
  for (const f of [...files].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    hash.update(`${f.name}\0${f.sha256}\n`);
  }
  return hash.digest('hex');
}

/** One item with a hash per file; null when it does not exist or is not shareable. */
export async function describeItem(
  kind: ShareItemKind,
  id: string,
): Promise<ShareItemDetail | null> {
  const local = await localItem(kind, id);
  if (!local || local.files.length === 0) return null;
  // one item at a time: several large files hashed in parallel would stall the disk
  return withKeyLock('share-hash', async () => {
    const files: ShareFileWithHash[] = [];
    for (const f of local.files) {
      files.push({ name: f.name, size: f.size, mtimeMs: f.mtimeMs, sha256: await sha256Of(f) });
    }
    const { bytes } = summarize(local);
    return { ...local.item, bytes, hash: itemHash(files), files };
  });
}

/** A file the manifest lists for this item; null for any other name. */
export async function resolveItemFile(
  kind: ShareItemKind,
  id: string,
  name: string,
): Promise<Pick<LocalFile, 'path' | 'content'> | null> {
  const local = await localItem(kind, id);
  return local?.files.find((f) => f.name === name) ?? null;
}
