/**
 * Melodiq's server requests, answered by the app itself [ID: LIB-DEVICE-SONGS-API]
 *
 * The part of the companion server's API that a host without a server needs: online search,
 * downloads and deleting a song on the device. Answers have the server's shape, so the host's own
 * pages and its phones (`handleHostApiRequest`, behind `phoneApiPolicy`) need no second way.
 */
import { extractYouTubeId } from '../../../server/src/plugins/melodiq/services/ultrastarTxt';
import { CompanionRequestError, type CompanionRequestInit } from '../companion/companionRequest';
import type { YouTubeResult } from '../companion/songDownloadApi';
import {
  addDeviceDownloads,
  clearDeviceDownloads,
  deleteDeviceSong,
  listDeviceDownloads,
  SONG_STORED,
  wouldReplaceSong,
  type DeviceDownloadRequest,
} from './deviceDownloads';
import { isDeviceSongHost } from './deviceSongHost';
import { deviceSongFolder } from './deviceSongIds';
import { hasSongStore, SongStore, type FoundVideo } from './songStorePlugin';
import { searchUsdb } from './usdbClient';

const MAX_VIDEOS = 25;

const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';

/** The requests of a download body; everything a device cannot do is left out. */
function readDownloads(body: unknown): DeviceDownloadRequest[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(body));
  } catch {
    return [];
  }
  return (Array.isArray(parsed) ? parsed : [parsed]).flatMap((entry: unknown) => {
    const request = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<
      string,
      unknown
    >;
    const [usdbId, artist, title] = [request.usdbId, request.artist, request.title].map(text);
    // `songId` changes a song that is there already ("change video"): not built yet
    if (!/^\d+$/.test(usdbId) || !artist || !title || request.songId) return [];
    const youtubeUrl = text(request.youtubeUrl);
    if (youtubeUrl && !extractYouTubeId(youtubeUrl)) return [];
    return [
      {
        usdbId,
        artist,
        title,
        ...(youtubeUrl ? { youtubeUrl } : {}),
        ...(request.newSongsOnly ? { newSongsOnly: true } : {}),
      },
    ];
  });
}

/** Queues what may be downloaded and names the rest, as the server does (#2227). */
async function startDownloads(requests: readonly DeviceDownloadRequest[]) {
  const replaces = await Promise.all(requests.map(wouldReplaceSong));
  const allowed = requests.filter((_, i) => !replaces[i]);
  if (allowed.length === 0) throw new CompanionRequestError(403, SONG_STORED);
  const refused = requests
    .filter((_, i) => replaces[i])
    .map(({ artist, title }) => ({ artist, title, error: SONG_STORED }));
  return { jobIds: addDeviceDownloads(allowed), ...(refused.length > 0 ? { refused } : {}) };
}

const clock = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

const toYouTubeResult = (video: FoundVideo): YouTubeResult => ({
  ...video,
  duration_string: clock(video.duration),
  url: `https://www.youtube.com/watch?v=${video.id}`,
  thumbnail: `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`,
});

async function searchVideos(params: URLSearchParams): Promise<YouTubeResult[]> {
  const query = text(params.get('q'));
  if (!query) throw new CompanionRequestError(400, 'Missing search query');
  const limit = Math.min(Math.max(Number(params.get('limit')) || 5, 1), MAX_VIDEOS);
  const { videos } = await SongStore.searchVideos({ query, limit });
  return videos.map(toYouTubeResult);
}

async function answerAsHost(
  method: string,
  [area, name, id]: string[],
  params: URLSearchParams,
  body: unknown,
): Promise<unknown> {
  switch (`${method} ${area}/${name ?? ''}`) {
    case 'GET usdb/search': {
      const query = text(params.get('q'));
      return query ? searchUsdb(query) : { songs: [], totalResults: 0, totalPages: 0 };
    }
    case 'POST usdb/download': {
      const requests = readDownloads(body);
      if (requests.length === 0) throw new CompanionRequestError(400, 'No valid jobs provided');
      return startDownloads(requests);
    }
    case 'GET usdb/jobs':
      return listDeviceDownloads();
    case 'GET usdb/status': {
      const job = listDeviceDownloads().find(({ jobId }) => jobId === id);
      if (!job) throw new CompanionRequestError(404, 'Job not found');
      return job;
    }
    case 'DELETE usdb/jobs':
      await clearDeviceDownloads(id);
      return { success: true };
    case 'GET youtube/search':
      return searchVideos(params);
    // Songs come from the device's own list, and there is no vocal separation
    case 'GET songs/':
    case 'GET separator/jobs':
      return [];
    default:
      throw new CompanionRequestError(501, 'The app cannot do this without a companion server');
  }
}

/** Song id of `/api/songs/<id>`: as it is from Melodiq's own pages, encoded from a phone. */
function songIdOf(path: string): string | undefined {
  const [, id] = /^\/api\/songs\/(.+)$/.exec(path) ?? [];
  return id && /^\w+%3A/i.test(id) ? decodeURIComponent(id) : id;
}

/**
 * The app's answer to `path`; null when a companion server has to answer. A song on this device
 * is deleted here even while a server is in use.
 */
export function answerOnDevice(
  path: string,
  { method = 'GET', body }: CompanionRequestInit = {},
): Promise<unknown> | null {
  if (!hasSongStore()) return null;
  const songId = method === 'DELETE' ? songIdOf(path) : undefined;
  const folder = songId && deviceSongFolder(songId);
  if (folder) return deleteDeviceSong(folder).then(() => ({ success: true }));
  if (!isDeviceSongHost()) return null;
  const { pathname, searchParams } = new URL(path, 'https://device.invalid');
  const segments = pathname.replace(/^\/api\//, '').split('/');
  return answerAsHost(method, segments, searchParams, body);
}
