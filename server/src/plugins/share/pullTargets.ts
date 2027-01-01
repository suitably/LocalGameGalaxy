import path from 'node:path';
import { shareKind, type ShareItem, type ShareItemKind } from './kinds';
import { PullError } from './pullClient';
import { targetFolderName } from './pullPlan';

/** Where the items of a pull go on this host, and how they get into its libraries. */

const SWITCHED_OFF: Record<ShareItemKind, string> = {
  song: 'This server takes no songs: its Melodiq plugin is switched off.',
  tabletop: 'This server takes no table games: its Tabletop plugin is switched off.',
};

/** Whether this server has a library for that kind at all. */
export const takesKind = (kind: ShareItemKind): boolean => shareKind(kind) !== undefined;

export function requireKind(kind: ShareItemKind): void {
  if (!takesKind(kind)) throw new PullError(SWITCHED_OFF[kind]);
}

/**
 * The folder an item goes to: that of the song with the same id, else one named like the other
 * side's. Null when this server has no place for that kind.
 */
export function targetFolder(item: ShareItem): string | null {
  const kind = shareKind(item.kind);
  const here = kind?.folderOf?.(item.id);
  if (here) return here;
  const root = kind?.targetRoot();
  return root ? path.join(root, targetFolderName(item)) : null;
}

export async function indexItem(kind: ShareItemKind, folder: string): Promise<void> {
  await shareKind(kind)?.index(folder);
}
