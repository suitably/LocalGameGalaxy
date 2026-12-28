import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { audit } from '../../../core/audit';
import { getRequestToken, hasPermission } from '../../../core/auth';
import { writeFileAtomic } from '../../../utils/atomicWrite';
import { resolveSecurePath } from '../../../utils/helpers';
import {
  MAX_SCORE_BYTES,
  SCORE_EXTENSIONS,
  marksPathFor,
  parseMarksBody,
  uniqueFileName,
} from '../../../utils/scoreFiles';
import { getSongCache, refreshSongFolder } from '../services/scanner';
import { attachmentHeader, isLibraryRoot, songArchiveEntries } from '../services/songArchive';
import { MAX_ZIP_BYTES, zipChunks, zipSize } from '../../../utils/zipStream';
import { streamBody } from '../../../utils/streamBody';
import {
  MAX_RECORDING_BYTES,
  RECORDING_EXTENSIONS,
  classifyUpload,
  createSongFolder,
  inSongFolder,
  mergeSongMeta,
  parseSongMetaBody,
  songCreationRoot,
  songMetaOf,
  writeSongMeta,
} from '../services/songFolder';
import { readMetaOrLog } from '../services/songMetaId';
import { parsePartSettings, withScoreParts } from '../services/partSettings';
import { storeUpload, uploadLimit } from '../services/uploadedFile';
import { mergeRefusal, mergeSongInto } from '../services/songMerge';
import { EDIT_DENIED, toClientSong } from './songs';
import type { HonoEnv, Song } from '../../../core/types';

/**
 * Song-folder library routes (#568): the song folder is the only store for Melodiq and Melodiq
 * Notes. They replace `/api/notes/pieces…` and the earlier `/api/songs/:id/scores` routes.
 */
export const songFilesRouter = new Hono<HonoEnv>();

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const client = (c: Context<HonoEnv>, song: Song) => toClientSong(song, getRequestToken(c) ?? '');
const canDelete = (c: Context<HonoEnv>) => hasPermission(c, 'allowSongDeletion');
const DELETE_DENIED = { error: 'Permission denied: deletion not allowed' };

type Lookup<T> = { ok: true; value: T } | { ok: false; response: Response };

/** The song and its folder, which must still lie in a library directory. */
function findSong(c: Context<HonoEnv>): Lookup<Song> {
  const song = getSongCache().find((s) => s.id === c.req.param('id'));
  if (!song) return { ok: false, response: c.json({ error: 'Song not found' }, 404) };
  if (!resolveSecurePath(song.folder)) {
    return { ok: false, response: c.json({ error: 'Access denied' }, 403) };
  }
  return { ok: true, value: song };
}

/** Only files the scan found can be addressed, which rules out path tricks. */
const scoreOf = (song: Song, file: string) => song.folderScores.find((s) => s.file === file);
const recordingOf = (song: Song, file: string) => song.recordings.find((r) => r.file === file);

/** The re-read song after a change; a folder that vanished answers with the old entry. */
async function refreshed(song: Song): Promise<Song> {
  const songs = await refreshSongFolder(song.folder);
  return songs.find((s) => s.id === song.id) ?? songs[0] ?? song;
}

// POST /api/songs — a new song folder without karaoke `.txt` ({ title, artist? })
songFilesRouter.post('/api/songs', async (c) => {
  const input = parseSongMetaBody(await c.req.json().catch(() => null));
  if (typeof input === 'string') return c.json({ error: input }, 400);
  if (!input.title) return c.json({ error: 'title is required' }, 400);
  const root = songCreationRoot();
  if (!root) return c.json({ error: 'No song library directory is configured' }, 409);
  try {
    const { folder, meta } = await createSongFolder(root, {
      title: input.title,
      artist: input.artist ?? '',
    });
    const song = (await refreshSongFolder(folder)).find((s) => s.id === meta.id);
    if (!song) throw new Error('Song folder vanished');
    return c.json(client(c, song), 201);
  } catch (e: unknown) {
    return c.json({ error: `Failed to create song: ${errorText(e)}` }, 500);
  }
});

/**
 * Serialises read-modify-write work on one song folder (`song.json` merges, picking a free file
 * name), so concurrent requests cannot lose each other's changes or overwrite a file.
 */
const inFolder = inSongFolder;

// PUT /api/songs/:id/meta — `song.json`: title and artist (used without `.txt`; need
// `allowSongEditing`), score labels (any key)
songFilesRouter.put('/api/songs/:id/meta', async (c) => {
  const found = findSong(c);
  if (!found.ok) return found.response;
  const song = found.value;
  const input = parseSongMetaBody(await c.req.json().catch(() => null));
  if (typeof input === 'string') return c.json({ error: input }, 400);
  const renames = input.title !== undefined || input.artist !== undefined;
  if (renames && !hasPermission(c, 'allowSongEditing')) return c.json(EDIT_DENIED, 403);
  const unknown = Object.keys(input.labels ?? {}).find((f) => !scoreOf(song, f));
  if (unknown) return c.json({ error: `Unknown score file: ${unknown}` }, 400);
  try {
    await inFolder(song.folder, async () =>
      writeSongMeta(song.folder, mergeSongMeta(await songMetaOf(song), input)),
    );
    return c.json(client(c, await refreshed(song)));
  } catch (e: unknown) {
    return c.json({ error: `Failed to update song: ${errorText(e)}` }, 500);
  }
});

const limitUpload = bodyLimit(uploadLimit(MAX_RECORDING_BYTES));

// POST /api/songs/:id/files — store a score or a recording (multipart field "file")
songFilesRouter.post('/api/songs/:id/files', limitUpload, async (c) => {
  const found = findSong(c);
  if (!found.ok) return found.response;
  const song = found.value;
  try {
    const body = await c.req.parseBody();
    const upload = body['file'];
    if (!(upload instanceof File)) return c.json({ error: 'No file uploaded (field "file")' }, 400);
    const kind = classifyUpload(upload.name);
    if (!kind) {
      return c.json(
        {
          error: 'Only sheet music (.mxl, .musicxml, .xml, .mid, .gp) or audio files are accepted',
        },
        400,
      );
    }
    const limit = kind.kind === 'score' ? MAX_SCORE_BYTES : MAX_RECORDING_BYTES;
    if (upload.size > limit) return c.json({ error: 'File is too large' }, 413);
    const label = typeof body['label'] === 'string' ? body['label'].trim() : '';
    const store = async (tempPath: string) => {
      // optional free-text name of a score (#563), stored in `song.json`; read first, so a file
      // that cannot be used refuses the upload before anything is stored
      const current = label && kind.kind === 'score' ? await songMetaOf(song) : null;
      // never overwrites: replacing a file is a delete (with its permission check) plus an
      // upload; the folder lock keeps concurrent uploads apart
      const name = uniqueFileName(
        song.folder,
        kind.name,
        kind.kind === 'score' ? SCORE_EXTENSIONS : RECORDING_EXTENSIONS,
      );
      await fs.promises.rename(tempPath, path.join(song.folder, name));
      if (current) {
        await writeSongMeta(song.folder, mergeSongMeta(current, { labels: { [name]: label } }));
      }
      return name;
    };
    const target = await storeUpload(song.folder, upload, (tempPath) =>
      inFolder(song.folder, () => store(tempPath)),
    );
    return c.json({
      success: true,
      file: target,
      kind: kind.kind,
      song: client(c, await refreshed(song)),
    });
  } catch (e: unknown) {
    return c.json({ error: `Failed to store file: ${errorText(e)}` }, 500);
  }
});

// POST /api/songs/:id/merge — move the scores and recordings of a song without `.txt` into another
// song ({ into }), e.g. a Melodiq song (#563); the emptied source folder is removed,
// so it takes the right to delete songs
songFilesRouter.post('/api/songs/:id/merge', async (c) => {
  if (!canDelete(c)) return c.json(DELETE_DENIED, 403);
  const found = findSong(c);
  if (!found.ok) return found.response;
  const body = (await c.req.json().catch(() => null)) as { into?: unknown } | null;
  const target = getSongCache().find((s) => s.id === body?.into);
  if (!target) return c.json({ error: 'Target song not found' }, 404);
  if (!resolveSecurePath(target.folder)) return c.json({ error: 'Access denied' }, 403);
  const refusal = mergeRefusal(found.value, target);
  if (refusal) return c.json({ error: refusal }, 400);
  try {
    const names = await inFolder(target.folder, () => mergeSongInto(found.value, target));
    audit('song.merged', c, { id: found.value.id, folder: found.value.folder, into: target.id });
    await refreshSongFolder(found.value.folder);
    return c.json({ song: client(c, await refreshed(target)), files: Object.fromEntries(names) });
  } catch (e: unknown) {
    return c.json({ error: `Failed to move files: ${errorText(e)}` }, 500);
  }
});

// GET /api/songs/:id/archive — the whole song folder as a ZIP (stored, streamed); `?token=` works,
// so a plain link can download it
songFilesRouter.get('/api/songs/:id/archive', async (c) => {
  const found = findSong(c);
  if (!found.ok) return found.response;
  const song = found.value;
  if (isLibraryRoot(song.folder)) {
    return c.json({ error: 'A library root is not a song folder' }, 400);
  }
  try {
    const entries = await songArchiveEntries(song.folder);
    const size = zipSize(entries);
    if (size > MAX_ZIP_BYTES || entries.length > 0xffff) {
      return c.json({ error: 'Song folder is too large for a ZIP download' }, 413);
    }
    const body = streamBody(c, () => Readable.from(zipChunks(entries)));
    return c.newResponse(body, 200, {
      'Content-Type': 'application/zip',
      'Content-Length': String(size),
      'Content-Disposition': attachmentHeader(`${path.basename(song.folder)}.zip`),
      'Cache-Control': 'no-store',
    });
  } catch (e: unknown) {
    return c.json({ error: `Failed to read song folder: ${errorText(e)}` }, 500);
  }
});

// DELETE /api/songs/:id/files/:file — remove a score (with marks and label) or an extra recording;
// the mix and its stems are not addressable here
songFilesRouter.delete('/api/songs/:id/files/:file', async (c) => {
  if (!canDelete(c)) return c.json(DELETE_DENIED, 403);
  const found = findSong(c);
  if (!found.ok) return found.response;
  const song = found.value;
  const file = c.req.param('file');
  const score = scoreOf(song, file);
  const filePath = score?.path ?? recordingOf(song, file)?.path;
  if (!filePath) return c.json({ error: 'File not found' }, 404);
  try {
    await fs.promises.rm(filePath, { force: true });
    if (score) {
      await fs.promises.rm(marksPathFor(filePath), { force: true });
      await inFolder(song.folder, async () => {
        const meta = await readMetaOrLog(song.folder);
        if (meta && (meta.labels[file] || meta.parts[file])) {
          const cleared = mergeSongMeta(meta, { labels: { [file]: '' } });
          await writeSongMeta(song.folder, withScoreParts(cleared, file, {}));
        }
      });
    }
    await refreshed(song);
    return c.json({ success: true });
  } catch (e: unknown) {
    return c.json({ error: `Failed to delete file: ${errorText(e)}` }, 500);
  }
});

// GET /api/songs/:id/scores/:file/marks — bar marks that align the score with a recording
songFilesRouter.get('/api/songs/:id/scores/:file/marks', async (c) => {
  const found = findSong(c);
  if (!found.ok) return found.response;
  const score = scoreOf(found.value, c.req.param('file'));
  if (!score) return c.json({ error: 'Score not found' }, 404);
  if (!score.marksPath) return c.json({ error: 'No marks stored' }, 404);
  try {
    c.header('Cache-Control', 'no-store');
    return c.json(JSON.parse(await fs.promises.readFile(score.marksPath, 'utf-8')));
  } catch (e: unknown) {
    return c.json({ error: `Failed to read marks: ${errorText(e)}` }, 500);
  }
});

// PUT /api/songs/:id/scores/:file/parts — hidden and renamed parts of a score in `song.json`
// ({ parts: { <part id>: { hidden?, playback?, name? } } }, replaces the score's settings; #564)
songFilesRouter.put('/api/songs/:id/scores/:file/parts', async (c) => {
  const found = findSong(c);
  if (!found.ok) return found.response;
  const song = found.value;
  const score = scoreOf(song, c.req.param('file'));
  if (!score) return c.json({ error: 'Score not found' }, 404);
  const body = (await c.req.json().catch(() => null)) as { parts?: unknown } | null;
  const parts = parsePartSettings(body?.parts);
  if (typeof parts === 'string') return c.json({ error: parts }, 400);
  try {
    await inFolder(song.folder, async () =>
      writeSongMeta(song.folder, withScoreParts(await songMetaOf(song), score.file, parts)),
    );
    return c.json(client(c, await refreshed(song)));
  } catch (e: unknown) {
    return c.json({ error: `Failed to store part settings: ${errorText(e)}` }, 500);
  }
});

// PUT /api/songs/:id/scores/:file/marks — store bar marks ({ marks, offsetSec?, audio? })
songFilesRouter.put('/api/songs/:id/scores/:file/marks', async (c) => {
  const found = findSong(c);
  if (!found.ok) return found.response;
  const score = scoreOf(found.value, c.req.param('file'));
  if (!score) return c.json({ error: 'Score not found' }, 404);
  const parsed = parseMarksBody(await c.req.json().catch(() => null));
  if (typeof parsed === 'string') return c.json({ error: parsed }, 400);
  try {
    await writeFileAtomic(marksPathFor(score.path), JSON.stringify(parsed));
    await refreshed(found.value);
    return c.json({ success: true });
  } catch (e: unknown) {
    return c.json({ error: `Failed to store marks: ${errorText(e)}` }, 500);
  }
});
