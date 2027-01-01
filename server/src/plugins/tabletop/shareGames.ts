import fs from 'node:fs';
import path from 'node:path';
import { serverConfig } from '../../config';
import type { TabletopGameEntry } from '../../core/types';
import { resolveSecurePath } from '../../utils/helpers';
import { folderFiles, statFile, versionKey } from '../share/itemFiles';
import type { LocalFile, LocalItem, ShareKind } from '../share/kinds';
import { ensureScanned } from './routes/library';
import { withoutMediaKeys } from './services/mediaAddresses';
import { getGameCache, parseGameFile, savedGamesRoot, upsertGameInCache } from './services/scanner';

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

const gameItem = (game: TabletopGameEntry): LocalItem => ({
  item: {
    kind: 'tabletop',
    id: game.id,
    title: game.name,
    creator: game.author ?? null,
    folder: path.basename(path.dirname(game.jsonPath)),
  },
  files: () => gameFiles(game),
});

/** The table games in a library share (ADR-0015 decision 4). */
export const gameShare: ShareKind = {
  kind: 'tabletop',
  list: () => shareableGames().map(gameItem),
  find: (id) => {
    const game = shareableGames().find((g) => g.id === id);
    return game ? gameItem(game) : null;
  },
  targetRoot: () => {
    ensureScanned();
    return savedGamesRoot();
  },
  index: async (folder) => {
    for (const name of await fs.promises.readdir(folder)) {
      if (!name.toLowerCase().endsWith('.json')) continue;
      const entry = await parseGameFile(path.join(folder, name));
      if (entry) upsertGameInCache(entry);
    }
  },
};
