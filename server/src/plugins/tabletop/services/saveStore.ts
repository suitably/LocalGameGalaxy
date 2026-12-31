import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { serverConfig } from '../../../config';
import { writeFileAtomic } from '../../../utils/atomicWrite';
import { withoutMediaKeys } from './mediaAddresses';

/**
 * Named table states (save games) and default templates on disk.
 *
 * Both live in `<tabletop save root>/.states/`; the scanner skips dot folders, so these files
 * never show up as games. Saves: `saves/<id>.json` (meta + game), each with a small copy of its
 * meta in `saves-meta/<id>.json`, so that listing does not read the game states (#1536).
 * Templates: `templates/<gameId>.json` (the game JSON a new table of that game starts from).
 */
const STATES_FOLDER = '.states';
const statesRoot = (): string => path.join(serverConfig.tabletopSaveRoot, STATES_FOLDER);
const savesDir = (): string => path.join(statesRoot(), 'saves');
const savesMetaDir = (): string => path.join(statesRoot(), 'saves-meta');
const templatesDir = (): string => path.join(statesRoot(), 'templates');

export interface TabletopSaveMeta {
  id: string;
  gameId: string;
  name: string;
  ownerId: string;
  ownerName: string;
  savedAt: number;
}

interface TabletopSaveFile extends TabletopSaveMeta {
  game: unknown;
}

/** The meta of a save, valid while the save file still has this size and time. */
interface StoredSaveMeta extends TabletopSaveMeta {
  size: number;
  mtimeMs: number;
}

const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const isSafeId = (id: string): boolean => SAFE_ID.test(id);

/** Names compare trimmed and case-insensitive, so "Round 1" and "round 1 " collide. */
export const normalizeSaveName = (name: string): string => name.trim().toLocaleLowerCase();

/** First free "name (n)" for a taken name. */
export function suggestFreeName(name: string, taken: Iterable<string>): string {
  const used = new Set(Array.from(taken, normalizeSaveName));
  const base = name.trim().replace(/\s+\(\d+\)$/, '');
  if (!used.has(normalizeSaveName(name))) return name.trim();
  for (let i = 2; ; i++) {
    const candidate = `${base} (${i})`;
    if (!used.has(normalizeSaveName(candidate))) return candidate;
  }
}

const savePath = (id: string) => path.join(savesDir(), `${id}.json`);
const saveMetaPath = (id: string) => path.join(savesMetaDir(), `${id}.json`);

const isMissing = (e: unknown): boolean => (e as NodeJS.ErrnoException)?.code === 'ENOENT';

/** Save files already reported as unreadable, so that each list request does not log them again. */
const reported = new Set<string>();

async function readSaveFile(file: string): Promise<TabletopSaveFile | null> {
  try {
    // saves of older apps may hold the key of whoever stored them (#2291)
    const text = withoutMediaKeys(await fs.promises.readFile(file, 'utf-8'));
    const data = JSON.parse(text) as TabletopSaveFile;
    return data && typeof data.id === 'string' ? data : null;
  } catch (e: unknown) {
    if (!isMissing(e) && !reported.has(file)) {
      reported.add(file);
      console.warn(`[Tabletop] Cannot read the save ${file}:`, e instanceof Error ? e.message : e);
    }
    return null;
  }
}

const toMeta = ({
  id,
  gameId,
  name,
  ownerId,
  ownerName,
  savedAt,
}: TabletopSaveMeta): TabletopSaveMeta => ({
  id,
  gameId,
  name,
  ownerId,
  ownerName,
  savedAt,
});

/** Stores the meta copy; without it `listSaves` reads the save file, so a failure is no error. */
async function writeSaveMeta(id: string, save: TabletopSaveMeta, stats: fs.Stats): Promise<void> {
  const stored: StoredSaveMeta = { ...toMeta(save), size: stats.size, mtimeMs: stats.mtimeMs };
  try {
    await fs.promises.mkdir(savesMetaDir(), { recursive: true });
    await writeFileAtomic(saveMetaPath(id), JSON.stringify(stored));
  } catch {
    // e.g. a read-only folder
  }
}

/** The stored meta copy, or null when it is missing or belongs to an earlier save file. */
async function readSaveMeta(id: string, stats: fs.Stats): Promise<TabletopSaveMeta | null> {
  try {
    const raw = JSON.parse(await fs.promises.readFile(saveMetaPath(id), 'utf-8')) as StoredSaveMeta;
    return raw.size === stats.size && raw.mtimeMs === stats.mtimeMs ? toMeta(raw) : null;
  } catch {
    return null;
  }
}

export async function listSaves(gameId?: string): Promise<TabletopSaveMeta[]> {
  const files = await fs.promises.readdir(savesDir()).catch(() => [] as string[]);
  const saves: TabletopSaveMeta[] = [];
  // one after another: without a meta copy (older saves) the whole game state is read once
  for (const file of files.filter((f) => f.endsWith('.json'))) {
    const id = file.slice(0, -'.json'.length);
    const stats = await fs.promises.stat(savePath(id)).catch(() => null);
    if (!stats) continue;
    let meta = await readSaveMeta(id, stats);
    if (!meta) {
      const save = await readSaveFile(savePath(id));
      if (!save) continue;
      meta = toMeta(save);
      await writeSaveMeta(id, meta, stats);
    }
    if (!gameId || meta.gameId === gameId) saves.push(meta);
  }
  return saves.sort((a, b) => b.savedAt - a.savedAt);
}

export async function getSave(id: string): Promise<TabletopSaveFile | null> {
  return isSafeId(id) ? readSaveFile(savePath(id)) : null;
}

async function storeSave(record: TabletopSaveFile): Promise<TabletopSaveMeta> {
  await fs.promises.mkdir(savesDir(), { recursive: true });
  const stats = await writeFileAtomic(savePath(record.id), JSON.stringify(record));
  await writeSaveMeta(record.id, record, stats);
  return toMeta(record);
}

export async function writeSave(
  meta: Omit<TabletopSaveMeta, 'id' | 'savedAt'> & { id?: string },
  game: unknown,
): Promise<TabletopSaveMeta> {
  return storeSave({
    ...meta,
    id: meta.id ?? crypto.randomBytes(8).toString('hex'),
    savedAt: Date.now(),
    game,
  });
}

/** Files a save under another game; its table and its date stay as they are. */
export function moveSave(save: TabletopSaveFile, gameId: string): Promise<TabletopSaveMeta> {
  return storeSave({ ...save, gameId });
}

export async function deleteSave(id: string): Promise<void> {
  await fs.promises.rm(savePath(id), { force: true });
  await fs.promises.rm(saveMetaPath(id), { force: true });
}

const templatePath = (gameId: string) => path.join(templatesDir(), `${gameId}.json`);

/** The stored default template of a game, as JSON text; null if there is none. */
export async function readTemplate(gameId: string): Promise<string | null> {
  if (!isSafeId(gameId)) return null;
  return fs.promises.readFile(templatePath(gameId), 'utf-8').catch(() => null);
}

export async function writeTemplate(gameId: string, json: string): Promise<void> {
  await fs.promises.mkdir(templatesDir(), { recursive: true });
  await writeFileAtomic(templatePath(gameId), json);
}

export async function deleteTemplate(gameId: string): Promise<boolean> {
  const file = templatePath(gameId);
  if (!fs.existsSync(file)) return false;
  await fs.promises.rm(file, { force: true });
  return true;
}
