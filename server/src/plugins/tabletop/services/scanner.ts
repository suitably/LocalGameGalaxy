import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import fg from 'fast-glob';
import { serverConfig } from '../../../config';
import type { TabletopGameEntry } from '../../../core/types';
import { isInsideDir } from '../../../utils/helpers';
import { createLibraryScan } from '../../../utils/libraryScan';

let GAME_CACHE: TabletopGameEntry[] = [];

export const getGameCache = (): TabletopGameEntry[] => GAME_CACHE;
export const setGameCache = (val: TabletopGameEntry[]): void => {
  GAME_CACHE = val;
};

/** Games saved from the client go to `<first tabletop directory>/saved/<name>/game.json`. */
const SAVED_FOLDER = 'saved';
export const savedGamesRoot = (): string => path.join(serverConfig.tabletopSaveRoot, SAVED_FOLDER);

/** Only saved games may be overwritten or deleted; the rest of the library stays read-only. */
export const isSavedGame = (entry: TabletopGameEntry): boolean =>
  path.resolve(entry.jsonPath).startsWith(path.resolve(savedGamesRoot()) + path.sep);

/** Puts one game into the cache right away (after a save), replacing an entry with the same id. */
export const upsertGameInCache = (entry: TabletopGameEntry): void => {
  GAME_CACHE = [...GAME_CACHE.filter((g) => g.id !== entry.id), entry];
  scan.noteChange(entry.jsonPath);
};

export const removeGameFromCache = (entry: TabletopGameEntry): void => {
  GAME_CACHE = GAME_CACHE.filter((g) => g.id !== entry.id);
  scan.noteChange(entry.jsonPath);
};

/**
 * Parses minimal game metadata from a JSON file.
 */
export async function parseGameFile(jsonPath: string): Promise<TabletopGameEntry | null> {
  const dirOfJson = path.dirname(jsonPath);
  if (path.basename(dirOfJson).toLowerCase() === 'assets') {
    return null;
  }

  let content: string;
  try {
    content = await fs.promises.readFile(jsonPath, 'utf-8');
  } catch {
    return null;
  }

  if (content.charCodeAt(0) === 0xfeff) {
    content = content.slice(1);
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(content) as Record<string, unknown>;
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }

  // Detect assets directory in same folder
  const candidateAssets = path.join(dirOfJson, 'assets');
  let assetsDir: string | null = null;
  try {
    if (fs.existsSync(candidateAssets) && fs.statSync(candidateAssets).isDirectory()) {
      assetsDir = candidateAssets;
    }
  } catch {
    // Ignore stat error
  }

  let format: 'flat-json' | 'pcio-folder' | 'tts-workshop' | 'unknown' = 'unknown';
  let widgetCount = 0;
  let cardCount = 0;

  if (parsed.widgets && typeof parsed.widgets === 'object' && !Array.isArray(parsed.widgets)) {
    const widgets = parsed.widgets as Record<string, unknown>;
    widgetCount = Object.keys(widgets).length;
    for (const val of Object.values(widgets)) {
      if (val && typeof val === 'object') {
        const obj = val as Record<string, unknown>;
        if (obj.type === 'card' || ('cardTypes' in obj && Boolean(obj.cardTypes))) {
          cardCount++;
        }
      }
    }
    format = parsed.format === 'tts-workshop' ? 'tts-workshop' : 'pcio-folder';
  } else if (typeof parsed.SaveName === 'string' && Array.isArray(parsed.ObjectStates)) {
    format = 'tts-workshop';
    parsed.name = parsed.SaveName; // so fallback logic uses it

    const countObjects = (objs: unknown[]): { w: number; c: number } => {
      let w = 0;
      let c = 0;
      for (const obj of objs) {
        if (!obj || typeof obj !== 'object') continue;
        w++;
        const record = obj as Record<string, unknown>;
        const objName = record.Name as string | undefined;

        if (objName === 'Card' || objName === 'Deck' || objName === 'DeckCustom') {
          const deckIds = record.DeckIDs;
          const contained = record.ContainedObjects;
          if (Array.isArray(deckIds)) {
            c += deckIds.length;
          } else if (Array.isArray(contained)) {
            c += contained.length;
          } else {
            c++;
          }
        }

        if (Array.isArray(record.ContainedObjects)) {
          const nested = countObjects(record.ContainedObjects);
          w += nested.w;
          c += nested.c;
        }
      }
      return { w, c };
    };

    const counts = countObjects(parsed.ObjectStates);
    widgetCount = counts.w;
    cardCount = counts.c;
  } else {
    const entries = Object.entries(parsed);
    const isFlat = entries.some(
      ([, v]) =>
        v &&
        typeof v === 'object' &&
        ('type' in (v as Record<string, unknown>) ||
          'cardTypes' in (v as Record<string, unknown>) ||
          'deck' in (v as Record<string, unknown>)),
    );

    if (isFlat) {
      widgetCount = entries.length;
      for (const [, val] of entries) {
        if (val && typeof val === 'object') {
          const obj = val as Record<string, unknown>;
          if (obj.type === 'card' || ('cardTypes' in obj && Boolean(obj.cardTypes))) {
            cardCount++;
          }
        }
      }
      format = 'flat-json';
    } else if (parsed.table && typeof parsed.table === 'object') {
      format = 'unknown';
      widgetCount = 0;
      cardCount = 0;
    } else {
      // Not a recognized tabletop game definition
      return null;
    }
  }

  const baseName = path.basename(jsonPath, '.json');
  const dirName = path.basename(dirOfJson);
  const fallbackName =
    baseName.toLowerCase() === 'template' ||
    baseName.toLowerCase() === 'game' ||
    baseName.toLowerCase() === 'room'
      ? dirName
      : baseName;

  const name =
    typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : fallbackName;
  const author =
    typeof parsed.author === 'string' && parsed.author.trim() ? parsed.author.trim() : undefined;
  const description =
    typeof parsed.description === 'string' && parsed.description.trim()
      ? parsed.description.trim()
      : undefined;

  let updatedAt = Date.now();
  try {
    const stat = await fs.promises.stat(jsonPath);
    updatedAt = Math.round(stat.mtimeMs);
  } catch {
    // Ignore stat error
  }

  const id = crypto.createHash('md5').update(jsonPath).digest('hex').slice(0, 16);

  return {
    id,
    name,
    author,
    description,
    widgetCount,
    cardCount,
    format,
    jsonPath,
    assetsDir,
    updatedAt,
    ...(format === 'tts-workshop' || parsed.companionPrivate === true ? { private: true } : {}),
  };
}

/**
 * A private game stays private (TTS plan D4): an overwrite cannot drop `companionPrivate`.
 * `json` is the pretty-printed game object from `parseGameBody`.
 */
export function keepPrivate(json: string): string {
  const game = JSON.parse(json) as Record<string, unknown>;
  return game.companionPrivate === true
    ? json
    : JSON.stringify({ ...game, companionPrivate: true }, null, 2);
}

/** Reads the game definitions of all configured tabletopDirectories. */
async function readGames(): Promise<TabletopGameEntry[]> {
  const startTime = Date.now();
  const dirs = serverConfig.tabletopDirectories || [];
  console.log(`[TabletopScanner] Starting scan of ${dirs.length} directories...`);
  const games: TabletopGameEntry[] = [];

  for (const dir of dirs) {
    try {
      if (!fs.existsSync(dir)) continue;

      const jsonFiles = await fg('**/*.json', {
        cwd: dir,
        absolute: true,
        ignore: ['**/node_modules/**', '**/.*', '**/assets/**'],
        onlyFiles: true,
      });

      for (const jsonPath of jsonFiles) {
        try {
          const game = await parseGameFile(jsonPath);
          if (game) games.push(game);
        } catch {
          // Ignore individual game parse error
        }
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      console.warn(`[TabletopScanner] Failed to scan ${dir}:`, msg);
    }
  }

  console.log(
    `[TabletopScanner] Read ${games.length} games in ${(Date.now() - startTime) / 1000}s.`,
  );
  return games;
}

/** `games` with these files read again: they changed after the scan may have read them (#1298). */
async function rereadGames(
  games: TabletopGameEntry[],
  jsonPaths: string[],
): Promise<TabletopGameEntry[]> {
  const changed = new Set(jsonPaths.map((p) => path.resolve(p)));
  const all = games.filter((g) => !changed.has(path.resolve(g.jsonPath)));
  const dirs = (serverConfig.tabletopDirectories || []).map((d) => path.resolve(d));
  for (const jsonPath of jsonPaths) {
    // a directory may have been removed from the config during the scan
    if (!dirs.some((dir) => isInsideDir(path.resolve(jsonPath), dir))) continue;
    const game = await parseGameFile(jsonPath).catch(() => null);
    if (game) all.push(game);
  }
  return all;
}

const scan = createLibraryScan<TabletopGameEntry>({
  name: 'TabletopScanner',
  read: readGames,
  reread: rereadGames,
  commit: (games) => {
    GAME_CACHE = games;
    console.log(`[TabletopScanner] Finished. Cached ${games.length} games.`);
  },
});

export const isScanning = scan.isScanning;

/** Scans all configured tabletopDirectories; a failure is logged and keeps the current games. */
export const scanGames = scan.runLogged;

/** Like `scanGames` for a caller that needs the outcome: rejects when the scan fails. */
export const rescanGames = scan.run;
