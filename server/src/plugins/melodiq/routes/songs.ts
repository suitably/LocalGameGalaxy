import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import fs from 'node:fs';
import path from 'node:path';
import { serverConfig } from '../../../config';
import { audit } from '../../../core/audit';
import { readJsonObject } from '../../../utils/body';
import { queryMatcher } from '../../../utils/searchText';
import { clampInt, isInsideDir, resolveSecurePath } from '../../../utils/helpers';
import {
  getScanState,
  getSongCache,
  isScanning,
  scanSongs,
  addOrUpdateSongInCache,
  refreshSongFolder,
  removeSongFromCache,
} from '../services/scanner';
import { deleteSongFromDisk } from '../services/songDelete';
import { newMediaFileName } from '../services/mediaFileName';
import { VIDEO_EXTENSIONS, inSongFolder } from '../services/songFolder';
import { storeUpload, uploadLimit } from '../services/uploadedFile';
import { findSongById } from '../services/songIds';
import { updateSongTxt, writeSongTxt } from '../services/songTxtFile';
import { setHeaders } from '../services/ultrastarTxt';
import type { HonoEnv, Song, ClientSong } from '../../../core/types';
import { describeCaller, getRequestToken, hasPermission } from '../../../core/auth';

export const songsRouter = new Hono<HonoEnv>();

export const EDIT_DENIED = { error: 'Permission denied: song editing not allowed' };

/** Largest music video the server takes; the parsed upload is still held in memory once. */
const MAX_VIDEO_BYTES = 2 * 1024 * 1024 * 1024;
const limitVideo = bodyLimit(uploadLimit(MAX_VIDEO_BYTES));

// `token` is the caller's own token; media URLs must never carry the master token.
export const toClientSong = (s: Song, token: string): ClientSong => {
  const secureUrl = (absPath: string | null): string | null => {
    if (!absPath) return null;
    if (absPath.startsWith('http://') || absPath.startsWith('https://')) {
      return absPath;
    }
    const version = s.mediaVersions?.[absPath];
    const query = `path=${encodeURIComponent(absPath)}&token=${encodeURIComponent(token)}`;
    return `/media?${query}${version === undefined ? '' : `&v=${version}`}`;
  };

  const {
    folderScores,
    folder,
    recordings,
    labels,
    partSettings,
    mediaVersions,
    searchString,
    ...rest
  } = s;
  void folder;
  void searchString;
  void mediaVersions;
  return {
    ...rest,
    video: secureUrl(s.video),
    audio: secureUrl(s.audio),
    originalAudio: secureUrl(s.originalAudio),
    instrumentalAudio: secureUrl(s.instrumentalAudio),
    vocalsAudio: secureUrl(s.vocalsAudio),
    hasSeparation: Boolean(s.hasSeparation),
    cover: secureUrl(s.cover),
    background: secureUrl(s.background),
    scores: folderScores.map((score) => ({
      file: score.file,
      url: secureUrl(score.path),
      hasMarks: !!score.marksPath,
      label: labels[score.file] || null,
      parts: partSettings[score.file] ?? {},
    })),
    recordings: recordings.map((r) => ({ file: r.file, url: secureUrl(r.path) })),
  };
};

/** A note line of an UltraStar `.txt` (`:`, `*`, `F`, `R` or `G`, then a space). */
const NOTE_LINE = /^[:*FRG]\s/m;

/** A list entry without the `.txt`, most of a list's size (#1446); `hasNotes` says if it has notes. */
const withoutTxt = ({ txtContent, ...song }: ClientSong) => ({
  ...song,
  // a song of another device says it itself: its `.txt` is not here
  hasNotes: song.hasNotes ?? NOTE_LINE.test(txtContent ?? ''),
});

// GET /api/songs — List / search songs with pagination. Songs without a karaoke `.txt` (sheet
// music only, #568) are left out unless `?all=1` (Melodiq Notes) asks for them.
// `?remote=1` adds the songs of the owner's other devices that are not here (Melodiq's library).
// `?txt=0` leaves the `.txt` out of each song; app versions before #1446 rely on it being there.
songsRouter.get('/api/songs', async (c) => {
  const page = clampInt(c.req.query('page'), 1, 1, Number.MAX_SAFE_INTEGER);
  const limit = clampInt(c.req.query('limit'), 10000, 1, 10000);
  const search = (c.req.query('search') || '').trim();
  const all = c.req.query('all') === '1';

  let results = all ? getSongCache() : getSongCache().filter((s) => s.karaoke);
  if (search) {
    const matches = queryMatcher(search);
    results = results.filter((s) => matches(s.searchString));
  }

  const token = getRequestToken(c) ?? '';
  const remote =
    c.req.query('remote') === '1' ? c.get('remoteSongs')?.list(getSongCache(), token, search) : [];

  const startIndex = (page - 1) * limit;
  const endIndex = startIndex + limit;
  const paginated = results.slice(startIndex, endIndex).map((s) => toClientSong(s, token));
  paginated.push(
    ...(remote ?? []).slice(
      Math.max(0, startIndex - results.length),
      Math.max(0, endIndex - results.length),
    ),
  );
  const slim = c.req.query('txt') === '0';

  c.header('X-Total-Count', String(results.length + (remote?.length ?? 0)));
  c.header('X-Page', String(page));
  c.header('X-Limit', String(limit));

  return c.json(slim ? paginated.map(withoutTxt) : paginated);
});

// GET /api/songs/:id — Single song
songsRouter.get('/api/songs/:id', async (c) => {
  const song = findSongById(getSongCache(), c.req.param('id'));

  const token = getRequestToken(c) ?? '';
  const found = song
    ? toClientSong(song, token)
    : await c.get('remoteSongs')?.get(c.req.param('id'), getSongCache(), token);
  if (!found) {
    return c.json({ error: 'Song not found' }, 404);
  }

  c.header('Cache-Control', 'no-store');
  return c.json(found);
});

// DELETE /api/songs/:id — Delete song + cleanup
songsRouter.delete('/api/songs/:id', async (c) => {
  const isMaster = c.get('isMasterToken');
  const apiKey = c.get('apiKey');

  if (!isMaster && (!apiKey || !apiKey.allowSongDeletion)) {
    return c.json({ error: 'Permission denied: Song deletion not allowed' }, 403);
  }

  const songId = c.req.param('id');
  const matches = getSongCache().filter((s) => s.id === songId);
  const song = matches[0];
  if (!song) return c.json({ error: 'Song not found in cache' }, 404);
  // deleting has no undo: never guess which song is meant (#1290)
  if (matches.length > 1) return c.json({ error: 'Several songs have this id' }, 409);

  const songFolder = song.folder;
  const safeFolder = resolveSecurePath(songFolder);
  if (!safeFolder) {
    return c.json({ error: 'Access denied or song directory not found' }, 403);
  }

  try {
    // resolve() drops a trailing slash, so "/music/" matches the folder "/music" (LS-07)
    const libraryRoots = serverConfig.directories.map((dir) => path.resolve(dir));
    const isRootConfigDir = libraryRoots.includes(safeFolder);
    if (isRootConfigDir && !song.txtPath) {
      return c.json({ error: 'A library root is not a song folder' }, 400);
    }
    const holdsLibraryRoot = libraryRoots.some((root) =>
      root.startsWith(safeFolder.endsWith(path.sep) ? safeFolder : safeFolder + path.sep),
    );
    if (!isRootConfigDir && holdsLibraryRoot) {
      return c.json({ error: 'The song folder contains a library root' }, 400);
    }
    const others = getSongCache().filter(
      (s) => s !== song && isInsideDir(path.resolve(s.folder), path.resolve(songFolder)),
    );
    await deleteSongFromDisk(song, safeFolder, isRootConfigDir, others);
    audit('song.deleted', c, { id: song.id, folder: safeFolder });

    // Immediately remove deleted song from in-memory cache
    removeSongFromCache(song);

    return c.json({ success: true });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return c.json({ error: `Failed to delete song: ${msg}` }, 500);
  }
});

// PUT /api/songs/:id/txt — Update lyrics
songsRouter.put('/api/songs/:id/txt', async (c) => {
  if (!hasPermission(c, 'allowSongEditing')) return c.json(EDIT_DENIED, 403);
  const songId = c.req.param('id');
  const { txtContent } = await readJsonObject<{ txtContent: unknown }>(c);

  if (!txtContent) return c.json({ error: 'Missing txtContent' }, 400);
  if (typeof txtContent !== 'string') return c.json({ error: 'txtContent must be text' }, 400);

  const song = getSongCache().find((s) => s.id === songId);
  if (!song) return c.json({ error: 'Song not found in cache' }, 404);
  if (!song.txtPath) return c.json({ error: 'Song does not have a text path' }, 400);

  const safePath = resolveSecurePath(song.txtPath);
  if (!safePath) {
    return c.json({ error: 'Access denied or song file not found' }, 403);
  }

  try {
    await writeSongTxt(safePath, txtContent);
    await addOrUpdateSongInCache(safePath);
    return c.json({ success: true });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return c.json({ error: `Failed to save song file: ${msg}` }, 500);
  }
});

// POST /api/songs/:id/video — Upload video file
songsRouter.post('/api/songs/:id/video', limitVideo, async (c) => {
  if (!hasPermission(c, 'allowSongEditing')) return c.json(EDIT_DENIED, 403);
  const songId = c.req.param('id');
  const song = getSongCache().find((s) => s.id === songId);
  if (!song || !song.txtPath) return c.json({ error: 'Song not found' }, 404);

  const songDir = path.dirname(song.txtPath);
  const safeFolder = resolveSecurePath(songDir);
  if (!safeFolder) return c.json({ error: 'Access denied' }, 403);

  try {
    const body = await c.req.parseBody();
    const uploadedFile = body['video'];

    if (!(uploadedFile instanceof File)) {
      return c.json({ error: 'No video file uploaded' }, 400);
    }

    const txtFilename = path.basename(song.txtPath);
    const safeName = txtFilename.substring(0, txtFilename.lastIndexOf('.'));
    const ext = (path.extname(uploadedFile.name) || '.mp4').toLowerCase();
    if (!VIDEO_EXTENSIONS.includes(ext)) {
      return c.json({ error: `Unsupported video type: ${ext}` }, 400);
    }
    const targetPath = path.join(safeFolder, `${safeName}${ext}`);
    // never overwrite the song's other files (e.g. a .webm used as its audio)
    const otherFiles = [song.txtPath, song.audio, song.cover, song.background];
    if (otherFiles.some((f) => f && path.resolve(f) === path.resolve(targetPath))) {
      return c.json({ error: 'The video name clashes with another song file' }, 409);
    }

    const videoFilename = await storeUpload(safeFolder, uploadedFile, (tempPath) =>
      inSongFolder(safeFolder, async () => {
        const target = { songDir: safeFolder, safeName };
        const file = await newMediaFileName(target, { base: safeName, ext, header: 'VIDEO' });
        await fs.promises.rename(tempPath, path.join(safeFolder, file));
        return file;
      }),
    );

    await updateSongTxt(song.txtPath, (current) => {
      if (current === null) throw new Error('The song file is gone');
      return setHeaders(current, { VIDEO: videoFilename });
    });

    await refreshSongFolder(safeFolder);
    return c.json({ success: true, video: videoFilename });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return c.json({ error: `Failed to update song video: ${msg}` }, 500);
  }
});

// POST /api/songs/refresh — Trigger rescan
songsRouter.post('/api/songs/refresh', (c) => {
  if (isScanning()) return c.json({ error: 'Scan already in progress' }, 409);
  scanSongs();
  return c.json({ message: 'Scan started' });
});

// GET /api/status — Server scan status & capability check
songsRouter.get('/api/status', (c) => c.json({ ...getScanState(), ...describeCaller(c) }));
