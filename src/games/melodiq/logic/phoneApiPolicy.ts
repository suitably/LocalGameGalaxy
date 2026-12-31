/**
 * What a phone may ask the companion server for through the host (`api_request`, #1734)
 * [ID: LOGIC-MELODIQ-PHONE-API]
 *
 * The host sends these requests with its own key, which may manage the server. So only the routes
 * the phone UI uses pass, each for the roles that see it there, and the request is built anew from
 * its known parts: a path from a phone never reaches `fetch` as it came.
 */
import type { CompanionRequestInit } from '../../../lib/companion/companionRequest';
import { can, type RoleAction } from './permissions';

/** The error a phone gets for a request the host does not pass on (status 403). */
export const PHONE_REQUEST_REFUSED = 'Not allowed for this phone';

interface PhoneRoute {
  method: string;
  /** Path segments after `/api`; `:id` stands for exactly one segment. */
  path: string;
  /** Needed right; without one every connected phone may ask. */
  action?: RoleAction;
}

const PHONE_ROUTES: readonly PhoneRoute[] = [
  { method: 'GET', path: 'songs' },
  // `GET songs/:id` is read in `phoneApiRequest`
  { method: 'DELETE', path: 'songs/:id', action: 'manage_songs' },
  // Favourites, and playlists as far as the song menu needs them; the old servers' whole-list
  // writes included (`songLibraryStore.ts`)
  { method: 'GET', path: 'melodiq/library/favorites' },
  { method: 'PUT', path: 'melodiq/library/favorites' },
  { method: 'PUT', path: 'melodiq/library/favorites/:id' },
  { method: 'DELETE', path: 'melodiq/library/favorites/:id' },
  { method: 'GET', path: 'melodiq/library/playlists' },
  { method: 'POST', path: 'melodiq/library/playlists' },
  { method: 'PUT', path: 'melodiq/library/playlists/:id' },
  { method: 'POST', path: 'melodiq/library/playlists/:id/songs' },
  { method: 'GET', path: 'usdb/search' },
  { method: 'GET', path: 'usdb/jobs' },
  { method: 'GET', path: 'usdb/status/:id' },
  { method: 'POST', path: 'usdb/download', action: 'download' },
  { method: 'GET', path: 'separator/jobs' },
  { method: 'POST', path: 'separator/job', action: 'manage_songs' },
  { method: 'GET', path: 'youtube/search', action: 'manage_songs' },
];

/** Fields of a plain catalogue download; any other one changes a song that is already there. */
const DOWNLOAD_FIELDS: readonly string[] = ['usdbId', 'artist', 'title', 'videoMode'];

export interface PhoneApiRequest {
  method: string;
  /** Path (every segment encoded) and query, ready for the companion server. */
  path: string;
  options: CompanionRequestInit;
  /** Set for `GET /api/songs`. */
  isSongList: boolean;
  /** Set for `GET /api/songs/:id`: the id, decoded. */
  songId?: string;
  /** Set for `GET /api/songs/:id?cover=1`: only the cover, which the host answers itself (#1735). */
  coverOnly?: boolean;
}

const decoded = (segment: string): string => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment; // an id with a plain `%`
  }
};

/** Encoded, so that a segment stays one: no slash, query or host in it. Undefined for `.` / `..`. */
const safeSegment = (segment: string): string | undefined => {
  const plain = decoded(segment);
  return plain === '' || plain === '.' || plain === '..' ? undefined : encodeURIComponent(plain);
};

/** The path below `/api/` built anew, when it is the one of `route`. */
const matchRoute = (route: PhoneRoute, segments: readonly string[]): string | undefined => {
  const pattern = route.path.split('/');
  if (pattern.length !== segments.length) return undefined;
  const parts = pattern.map((part, i) =>
    part === ':id' ? safeSegment(segments[i]) : part === segments[i] ? part : undefined,
  );
  return parts.includes(undefined) ? undefined : parts.join('/');
};

/**
 * The body of a phone that may download but not change songs, or null when it asks for more than
 * plain downloads. Each gets the host's mark `newSongsOnly`: artist and title alone can name a song
 * that is there, and the host's key may replace it (#2233). Older servers ignore the mark.
 */
const newSongsBody = (body: unknown): string | null => {
  try {
    const parsed: unknown = JSON.parse(String(body));
    const jobs: unknown[] = Array.isArray(parsed) ? parsed : [parsed];
    const plain = jobs.every(
      (job) =>
        typeof job === 'object' &&
        job !== null &&
        Object.keys(job).every((key) => DOWNLOAD_FIELDS.includes(key)),
    );
    return plain
      ? JSON.stringify(jobs.map((job) => ({ ...(job as object), newSongsOnly: true })))
      : null;
  } catch {
    return null;
  }
};

/** Method, text body and time limit; headers and everything else of a phone are dropped. */
const safeOptions = (method: string, options: Record<string, unknown>): CompanionRequestInit => ({
  method,
  ...(typeof options.body === 'string' && method !== 'GET' ? { body: options.body } : {}),
  ...(typeof options.timeoutMs === 'number' ? { timeoutMs: options.timeoutMs } : {}),
});

/** The request the host may make for a phone with `role`, or null when it must not. */
export function phoneApiRequest(
  role: string,
  path: unknown,
  options: unknown,
): PhoneApiRequest | null {
  if (typeof path !== 'string' || !path.startsWith('/api/')) return null;
  const init = (typeof options === 'object' && options !== null ? options : {}) as Record<
    string,
    unknown
  >;
  const method = typeof init.method === 'string' ? init.method.toUpperCase() : 'GET';

  // A song id of the host's own folder is a file path (`local:Artist/Song.txt`) and comes unencoded
  const [, songId, cover] = /^\/api\/songs\/([^?]+)(\?cover=1)?$/.exec(path) ?? [];
  if (method === 'GET' && songId) {
    const id = safeSegment(songId);
    if (!id) return null;
    return {
      method,
      path: `/api/songs/${id}`,
      options: safeOptions(method, init),
      isSongList: false,
      songId: decoded(songId),
      ...(cover ? { coverOnly: true } : {}),
    };
  }

  const [, pathname, query] = /^\/api\/([^?#]+)(\?[^#]*)?$/.exec(path) ?? [];
  if (!pathname) return null;
  const segments = pathname.replace(/\/$/, '').split('/');
  for (const route of PHONE_ROUTES) {
    if (route.method !== method) continue;
    const matched = matchRoute(route, segments);
    if (!matched) continue;
    if (route.action && !can(role, route.action)) return null;
    const requestOptions = safeOptions(method, init);
    if (route.path === 'usdb/download' && !can(role, 'manage_songs')) {
      const body = newSongsBody(init.body);
      if (body === null) return null;
      requestOptions.body = body;
    }
    return {
      method,
      path: `/api/${matched}${query ?? ''}`,
      options: requestOptions,
      isSongList: route.path === 'songs',
    };
  }
  return null;
}
