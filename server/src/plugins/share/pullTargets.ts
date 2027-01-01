import fs from 'node:fs';
import path from 'node:path';
import type { ShareItem, ShareItemKind } from './manifest';
import { targetFolderName } from './pullPlan';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { getSongCache, refreshSongFolder } from '../../plugins/melodiq/services/scanner';
import { songCreationRoot } from '../../plugins/melodiq/services/songFolder';
import { ensureScanned } from '../../plugins/tabletop/routes/library';
import {
  parseGameFile,
  savedGamesRoot,
  upsertGameInCache,
} from '../../plugins/tabletop/services/scanner';

/** Where the items of a pull go on this host, and how they get into its libraries. */

/** Where an item's files go; null when this server has no place for that kind. */
function targetRoot(kind: ShareItemKind): string | null {
  if (kind === 'song') return songCreationRoot();
  ensureScanned();
  return savedGamesRoot();
}

/**
 * The folder an item goes to: that of the song with the same id, else one named like the other
 * side's. Null when this server has no place for that kind. Only the exact id counts: different
 * songs can share a former one (`findSongById`), and files would be added to the wrong song.
 */
export function targetFolder(item: ShareItem): string | null {
  const song = item.kind === 'song' ? getSongCache().find((s) => s.id === item.id) : undefined;
  if (song && fs.existsSync(song.folder)) return song.folder;
  const root = targetRoot(item.kind);
  return root ? path.join(root, targetFolderName(item)) : null;
}

export async function indexItem(kind: ShareItemKind, folder: string): Promise<void> {
  if (kind === 'song') {
    await refreshSongFolder(folder);
    return;
  }
  for (const name of await fs.promises.readdir(folder)) {
    if (!name.toLowerCase().endsWith('.json')) continue;
    const entry = await parseGameFile(path.join(folder, name));
    if (entry) upsertGameInCache(entry);
  }
}
