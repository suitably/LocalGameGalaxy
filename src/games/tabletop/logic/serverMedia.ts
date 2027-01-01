/**
 * Current image addresses for a stored copy of a server game [ID: GAME-TABLETOP-SERVER-MEDIA]
 *
 * An imported server game shows images as `<server>/tabletop/media?path=…&token=…`. A session,
 * device copy or named save keeps the address and token of the day it was stored; both change
 * (new tunnel address, new API key), and then the images are missing on every device of the room.
 */
import { companionRequest } from '../../../lib/companion/companionHttp';
import { companionConnection } from '../../../lib/companion/companionSettings';
import type { TabletopGameDefinition } from './types';

const MEDIA_URL = /https?:\/\/[^/"\\\s]+\/tabletop\/media\?path=([^&"\\\s]+)&token=[^&"\\\s]*/g;
/** A server that does not answer must not hold up a table that is stored on this device. */
const TIMEOUT_MS = 5000;

/** Replaces the media URLs whose file the server still offers; all others stay as they are. */
export function replaceMediaUrls(
  game: TabletopGameDefinition,
  assetMap: Record<string, string>,
): TabletopGameDefinition {
  const current = new Map<string, string>();
  for (const url of Object.values(assetMap)) {
    for (const [match, path] of url.matchAll(MEDIA_URL)) current.set(path, match);
  }
  const before = JSON.stringify(game);
  const after = before.replace(MEDIA_URL, (url, path: string) => current.get(path) ?? url);
  return after === before ? game : (JSON.parse(after) as TabletopGameDefinition);
}

/** The stored game with the server's current media URLs; unchanged when the server is away. */
export async function refreshServerMedia(
  serverId: string,
  game: TabletopGameDefinition,
): Promise<TabletopGameDefinition> {
  if (!companionConnection() || JSON.stringify(game).search(MEDIA_URL) < 0) return game;
  try {
    const { assetMap } = await companionRequest<{ assetMap: Record<string, string> }>(
      `/api/tabletop/games/${encodeURIComponent(serverId)}/raw`,
      { signal: AbortSignal.timeout(TIMEOUT_MS) },
    );
    return replaceMediaUrls(game, assetMap);
  } catch {
    // offline, or a game of another server: images may still be in the device's cache
    return game;
  }
}
