/**
 * The song a TV screen gets, without the host's companion key [ID: LOGIC-MELODIQ-TV-SONG-DATA]
 *
 * The companion server puts the caller's key into its media URLs, on the host one that may manage
 * the server, and anyone with the party code can join as a screen (#2159). A screen with a media
 * key gets absolute URLs with that key (`songForScreen`); any other gets no media URL, but the
 * files over its data channel (`songWithFiles`, `tvMediaTransfer.ts`).
 */
import type { Song, SongMeta } from '../db';
import { withHelperToken } from '../gameplay/logic/mediaUrls';
import { carriesCompanionKey, mapTexts } from './phoneSafeData';
import { MEDIA_FIELDS } from './tvMediaTransfer';

type MediaSong = Song | SongMeta;

const MEDIA_ROUTE = '/media?';

/** The query of a media URL, absolute or relative, of the server at `helperUrl`; null for others. */
function companionMediaQuery(value: unknown, helperUrl: string): string | null {
  if (typeof value !== 'string') return null;
  const path = value.startsWith(`${helperUrl}/`) ? value.slice(helperUrl.length) : value;
  return path.startsWith(MEDIA_ROUTE) ? path.slice(MEDIA_ROUTE.length) : null;
}

/** Whether any of the song's URLs, also of a cover or a score, is the companion server's. */
export function hasCompanionMedia(song: MediaSong, helperUrl: string): boolean {
  let found = false;
  mapTexts(song, (text) => {
    found ||= companionMediaQuery(text, helperUrl) !== null;
    return text;
  });
  return found;
}

/**
 * The song as a screen may have it: with `mediaKey` in the server's media URLs, or for null
 * without them, and without scores, which are nothing but such URLs. `helperUrl` has no trailing
 * slash. Other URLs that carry a key are left out as well.
 */
export function songForScreen(
  song: MediaSong,
  helperUrl: string,
  mediaKey: string | null,
): MediaSong {
  const safe = mapTexts(song, (text) => {
    const query = companionMediaQuery(text, helperUrl);
    if (query === null) return carriesCompanionKey(text) ? undefined : text;
    if (mediaKey === null) return undefined;
    const own = query.split('&').filter((param) => !/^token=/i.test(param));
    return `${helperUrl}${MEDIA_ROUTE}${[...own, `token=${encodeURIComponent(mediaKey)}`].join('&')}`;
  });
  if (mediaKey === null && 'scores' in safe) delete safe.scores;
  return safe;
}

/** File name in the `path` parameter of a media URL; the TV tells an AVI video by it. */
export function mediaFileName(url: string): string {
  const path = new URLSearchParams(url.slice(url.indexOf('?') + 1)).get('path') ?? '';
  return path.split(/[\\/]/).pop() || 'media';
}

/**
 * The song with its media on the server as files the host loads (`load`) once they are sent: one
 * file for fields with the same URL. `isVideo`: only the video needs this file.
 */
export function songWithFiles(
  song: MediaSong,
  helperUrl: string,
  token: string,
  load: (url: string, isVideo: boolean) => Promise<File | null>,
): MediaSong {
  const urls = new Map<string, (typeof MEDIA_FIELDS)[number][]>();
  for (const field of MEDIA_FIELDS) {
    const query = companionMediaQuery(song[field], helperUrl);
    if (query === null) continue;
    const url = withHelperToken(`${helperUrl}${MEDIA_ROUTE}${query}`, token);
    urls.set(url, [...(urls.get(url) ?? []), field]);
  }
  const files: Record<string, unknown> = {};
  for (const [url, fields] of urls) {
    const isVideo = fields.every((field) => field === 'video');
    const file = { getFile: () => load(url, isVideo) };
    for (const field of fields) files[field] = file;
  }
  return { ...song, ...files };
}
