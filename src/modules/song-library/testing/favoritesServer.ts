import { withFavorite } from '../songLibrary';

/** Test double of the companion's favourites and playlists routes, used through a stubbed `fetch`. */
export interface FavoritesServer {
  favorites: string[];
  /** False: no answer, like a server that is still starting. */
  up: boolean;
  /** False: a server from before #1294 without the routes for one song. */
  singleSong: boolean;
  /** Every changing request, as `METHOD path`. */
  writes: string[];
  /** Set to hold back the answers to `GET …/favorites` (built when asked) until it resolves. */
  slowRead: Promise<void> | null;
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
}

const BASE = '/api/melodiq/library';

export function createFavoritesServer(favorites: string[]): FavoritesServer {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const server: FavoritesServer = {
    favorites,
    up: true,
    singleSong: true,
    writes: [],
    slowRead: null,
    fetch: async (url, init = {}) => {
      if (!server.up) throw new TypeError('Failed to fetch');
      const path = url.slice(url.indexOf(BASE) + BASE.length);
      const method = init.method ?? 'GET';
      if (method !== 'GET') server.writes.push(`${method} ${path}`);
      if (path === '/playlists') return json([]);
      if (path === '/favorites') {
        if (method === 'PUT') {
          server.favorites = (JSON.parse(String(init.body)) as { songIds: string[] }).songIds;
          return json({ songIds: server.favorites });
        }
        const answer = json({ songIds: server.favorites });
        await server.slowRead;
        return answer;
      }
      if (!server.singleSong) return new Response('404 Not Found', { status: 404 });
      const songId = decodeURIComponent(path.replace('/favorites/', ''));
      server.favorites = withFavorite(server.favorites, songId, method === 'PUT');
      return json({ songIds: server.favorites });
    },
  };
  return server;
}
