import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { getRequester } from '../../../core/auth';
import {
  addPlaylistSongs,
  createPlaylist,
  deletePlaylist,
  getFavorites,
  getPlaylist,
  LibraryNotSavedError,
  listVisiblePlaylists,
  movePlaylistSong,
  parsePlaylistName,
  parseSongIds,
  removePlaylistSong,
  setFavorite,
  setFavorites,
  updatePlaylist,
  type StoredPlaylist,
} from '../services/songLibrary';
import type { HonoEnv } from '../../../core/types';

/**
 * Song library per API user (#636, ADR-0010): favourites and playlists. A playlist is edited by its
 * owner only; others see it read-only while it is `shared`, and not at all otherwise.
 */
export const songLibraryRouter = new Hono<HonoEnv>();

/** 507 for a full disk, so that the app says "not saved" (#2263); the rest is for the app's handler. */
songLibraryRouter.onError((err, c) => {
  if (!(err instanceof LibraryNotSavedError)) throw err;
  return c.json({ error: err.message }, err.diskFull ? 507 : 500);
});

const BASE = '/api/melodiq/library';

const view = (c: Context<HonoEnv>, p: StoredPlaylist) => {
  const { ownerId, ...rest } = p;
  return { ...rest, mine: ownerId === getRequester(c).id };
};

const readBody = async (c: Context<HonoEnv>): Promise<Record<string, unknown>> => {
  const body: unknown = await c.req.json().catch(() => null);
  return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
};

songLibraryRouter.get(`${BASE}/favorites`, (c) =>
  c.json({ songIds: getFavorites(getRequester(c).id) }),
);

songLibraryRouter.put(`${BASE}/favorites`, async (c) => {
  const songIds = parseSongIds((await readBody(c)).songIds);
  if (!songIds) return c.json({ error: 'songIds must be an array' }, 400);
  return c.json({ songIds: setFavorites(getRequester(c).id, songIds) });
});

/** One song, so that a client without the whole list, or an old one, cannot replace it (#1294). */
songLibraryRouter.on(['PUT', 'DELETE'], `${BASE}/favorites/:songId`, (c) => {
  const [songId] = parseSongIds([c.req.param('songId')]) ?? [];
  if (!songId) return c.json({ error: 'Invalid song id' }, 400);
  return c.json({ songIds: setFavorite(getRequester(c).id, songId, c.req.method === 'PUT') });
});

songLibraryRouter.get(`${BASE}/playlists`, (c) =>
  c.json(listVisiblePlaylists(getRequester(c).id).map((p) => view(c, p))),
);

songLibraryRouter.post(`${BASE}/playlists`, async (c) => {
  const body = await readBody(c);
  const name = parsePlaylistName(body.name);
  if (!name) return c.json({ error: 'name is required' }, 400);
  const playlist = createPlaylist(getRequester(c), {
    name,
    songs: parseSongIds(body.songs) ?? [],
    shared: body.shared === true,
  });
  return c.json(view(c, playlist), 201);
});

/** The playlist if the requester may see it (owner, or shared); `owned` tells whether they own it. */
const findVisible = (c: Context<HonoEnv>) => {
  const playlist = getPlaylist(c.req.param('id') ?? '');
  const owned = playlist?.ownerId === getRequester(c).id;
  return playlist && (owned || playlist.shared) ? { playlist, owned } : null;
};

/** Lets only the owner of the playlist `:id` through. */
const ownerOnly: MiddlewareHandler<HonoEnv> = async (c, next) => {
  const found = findVisible(c);
  if (!found) return c.json({ error: 'Playlist not found' }, 404);
  if (!found.owned) return c.json({ error: 'Only the owner can change this playlist' }, 403);
  return next();
};

/** The changed playlist; 404 when it was deleted while the request was read. */
const answer = (c: Context<HonoEnv>, playlist: StoredPlaylist | undefined) =>
  playlist ? c.json(view(c, playlist)) : c.json({ error: 'Playlist not found' }, 404);

songLibraryRouter.put(`${BASE}/playlists/:id`, ownerOnly, async (c) => {
  const body = await readBody(c);
  const patch: Partial<Pick<StoredPlaylist, 'name' | 'songs' | 'shared'>> = {};
  if (body.name !== undefined) {
    const name = parsePlaylistName(body.name);
    if (!name) return c.json({ error: 'name must not be empty' }, 400);
    patch.name = name;
  }
  if (body.songs !== undefined) {
    const songs = parseSongIds(body.songs);
    if (!songs) return c.json({ error: 'songs must be an array' }, 400);
    patch.songs = songs;
  }
  if (typeof body.shared === 'boolean') patch.shared = body.shared;
  return answer(c, updatePlaylist(c.req.param('id'), patch));
});

/**
 * Changes to single songs, so that two devices cannot undo each other's (#1314): each route changes
 * the list as it is now and answers with the playlist.
 */
songLibraryRouter.post(`${BASE}/playlists/:id/songs`, ownerOnly, async (c) => {
  const songs = parseSongIds((await readBody(c)).songs);
  if (!songs) return c.json({ error: 'songs must be an array' }, 400);
  return answer(c, addPlaylistSongs(c.req.param('id'), songs));
});

songLibraryRouter.delete(`${BASE}/playlists/:id/songs/:songId`, ownerOnly, (c) => {
  const [songId] = parseSongIds([c.req.param('songId')]) ?? [];
  if (!songId) return c.json({ error: 'Invalid song id' }, 400);
  return answer(c, removePlaylistSong(c.req.param('id'), songId));
});

/** Moves a song: the body names the song it goes directly `before` or `after`. */
songLibraryRouter.put(`${BASE}/playlists/:id/songs/:songId`, ownerOnly, async (c) => {
  const body = await readBody(c);
  const side = body.before !== undefined ? 'before' : 'after';
  const [songId] = parseSongIds([c.req.param('songId')]) ?? [];
  const [neighbour] = parseSongIds([body[side]]) ?? [];
  if (!songId || !neighbour) return c.json({ error: 'before or after must be a song id' }, 400);
  return answer(c, movePlaylistSong(c.req.param('id'), songId, { side, songId: neighbour }));
});

songLibraryRouter.delete(`${BASE}/playlists/:id`, (c) => {
  const found = findVisible(c);
  if (!found) return c.json({ error: 'Playlist not found' }, 404);
  if (!found.owned && !c.get('isMasterToken')) {
    return c.json({ error: 'Only the owner can delete this playlist' }, 403);
  }
  deletePlaylist(found.playlist.id);
  return c.json({ success: true });
});
