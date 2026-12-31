/**
 * What the deck collection keeps about a video besides its link [ID: GAME-TUNETRACE-VIDEO-INFO]
 */
import type { VideoInfo } from './additions';
import { youtubeUrl } from './corrections';

const AT_ONCE = 6;
const NOTHING: VideoInfo = { title: '', hash: '' };

/**
 * The collection's `verifyYoutubeLinks.py` finds changed videos by this value: SHA-256 of the
 * video's title followed by its channel's name. A row without it counts as changed there.
 */
async function hashedInfo(title: string, channel: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(title + channel));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Empty when YouTube does not tell. */
export async function fetchVideoInfo(youtubeId: string): Promise<VideoInfo> {
  const query = new URLSearchParams({ format: 'json', url: youtubeUrl(youtubeId) });
  try {
    const response = await fetch(`https://www.youtube.com/oembed?${query}`, {
      signal: AbortSignal.timeout(10_000),
      credentials: 'omit',
    });
    const { title, author_name: channel } = (await response.json()) as Record<string, unknown>;
    if (!response.ok || typeof title !== 'string') return NOTHING;
    // Without HTTPS the browser has no `crypto.subtle`; the title alone is still worth having.
    const hash =
      typeof channel === 'string' ? await hashedInfo(title, channel).catch(() => '') : '';
    return { title, hash };
  } catch {
    return NOTHING;
  }
}

/** By video id, a few at a time. */
export async function fetchVideoInfos(ids: readonly string[]): Promise<Map<string, VideoInfo>> {
  const infos = new Map<string, VideoInfo>();
  const open = [...new Set(ids)];
  while (open.length) {
    const some = open.splice(0, AT_ONCE);
    const found = await Promise.all(some.map(fetchVideoInfo));
    some.forEach((id, i) => infos.set(id, found[i]));
  }
  return infos;
}
