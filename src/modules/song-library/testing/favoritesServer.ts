import {
  addSongIds,
  placeSongId,
  withFavorite,
  type LibraryPlaylist,
  type SongPlace,
} from '../songLibrary';

/** Test double of the companion's favourites and playlists routes, used through a stubbed `fetch`. */
export interface FavoritesServer {
  favorites: string[];
  playlists: LibraryPlaylist[];
  /** False: no answer, like a server that is still starting. */
  up: boolean;
  /** False: a server from before #1294 and #1314 without the routes for one song. */
  singleSong: boolean;
  /** Every changing request, as `METHOD path`. */
  writes: string[];
  /** Set to hold back the answers to `GET …/favorites` (built when asked) until it resolves. */
  slowRead: Promise<void> | null;
  /** Set to hold back the answers to changes of playlists (made when asked) until it resolves. */
  slowPlaylistWrite: Promise<void> | null;
  /** Asked before every request (`METHOD path`); an answer from here replaces the server's own. */
  instead: ((request: string, init: RequestInit) => Promise<Response> | undefined) | null;
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
}

const BASE = '/api/melodiq/library';

/** `POST …/songs`, `DELETE …/songs/:songId` and `PUT …/songs/:songId`. */
const changedSongs = (
  ids: string[],
  method: string,
  songId: string,
  body: { songs?: string[] } & SongPlace,
): string[] => {
  if (method === 'POST') return [...addSongIds(ids, body.songs ?? [])];
  if (method === 'DELETE') return ids.filter((id) => id !== songId);
  return [...placeSongId(ids, songId, body)];
};

export function createFavoritesServer(favorites: string[]): FavoritesServer {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const server: FavoritesServer = {
    favorites,
    playlists: [],
    up: true,
    singleSong: true,
    writes: [],
    slowRead: null,
    slowPlaylistWrite: null,
    instead: null,
    fetch: async (url, init = {}) => {
      if (!server.up) throw new TypeError('Failed to fetch');
      const path = url.slice(url.indexOf(BASE) + BASE.length);
      const method = init.method ?? 'GET';
      const instead = server.instead?.(`${method} ${path}`, init);
      if (instead) return instead;
      if (method !== 'GET') server.writes.push(`${method} ${path}`);
      if (path === '/playlists') {
        if (method === 'GET') return json(server.playlists);
        const input = JSON.parse(String(init.body)) as Pick<
          LibraryPlaylist,
          'name' | 'songs' | 'shared'
        >;
        const created = { ...input, id: `new-${input.name}`, mine: true, updatedAt: 1 };
        server.playlists = [...server.playlists, created];
        await server.slowPlaylistWrite;
        return json(created);
      }
      if (path.startsWith('/playlists/')) {
        const [, , id, songs, songId] = path.split('/').map(decodeURIComponent);
        if (method === 'DELETE' && !songs) {
          server.playlists = server.playlists.filter((p) => p.id !== id);
          await server.slowPlaylistWrite;
          return json({ ok: true });
        }
        if (songs && !server.singleSong) return new Response('404 Not Found', { status: 404 });
        const playlist = server.playlists.find((p) => p.id === id);
        if (!playlist) return json({ error: 'Playlist not found' }, 404);
        const body = JSON.parse(String(init.body ?? '{}')) as Partial<LibraryPlaylist> & SongPlace;
        const next = !songs
          ? { ...playlist, ...body }
          : { ...playlist, songs: changedSongs(playlist.songs, method, songId, body) };
        server.playlists = server.playlists.map((p) => (p.id === id ? next : p));
        return json(next);
      }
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

/** A request that gets no answer: ends only when the app gives up on it. */
export const noAnswer = (init: RequestInit) =>
  new Promise<Response>((_, reject) => {
    init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
  });
