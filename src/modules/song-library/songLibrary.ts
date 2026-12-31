/**
 * Song library browsing (#636, ADR-0010): pure grouping, sorting and filtering of the song list by
 * artist and album, plus favourite and playlist helpers. No storage, no React.
 */
import { queryMatcher } from '../../lib/utils/searchText';

/** The song fields the library needs (a subset of `SongMeta`). */
export interface LibrarySong {
  id: string;
  title: string;
  artist: string;
  album?: string;
}

export type LibraryTab = 'all' | 'artists' | 'albums' | 'favorites' | 'playlists';

export const LIBRARY_TABS: readonly LibraryTab[] = [
  'all',
  'artists',
  'albums',
  'favorites',
  'playlists',
];

/** A playlist as the library shows it; `mine` is false for a playlist another user shares. */
export interface LibraryPlaylist {
  id: string;
  name: string;
  songs: string[];
  shared: boolean;
  mine: boolean;
  ownerName?: string;
  updatedAt: number;
}

export interface AlbumGroup<S extends LibrarySong = LibrarySong> {
  /** Stable key: artist and album; the album part is '' for "Unknown album". */
  key: string;
  album: string;
  artist: string;
  songs: S[];
}

export interface ArtistGroup<S extends LibrarySong = LibrarySong> {
  artist: string;
  albums: AlbumGroup<S>[];
  songCount: number;
}

/** Order of names in the library: case and accents do not matter, numbers count as numbers. */
export const libraryCollator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

const byTitle = (a: LibrarySong, b: LibrarySong) => libraryCollator.compare(a.title, b.title);

/** Trimmed album name; '' means "Unknown album". */
const albumOf = (song: LibrarySong): string => song.album?.trim() ?? '';

/** Trimmed artist name; '' means "Unknown artist". */
const artistOf = (song: LibrarySong): string => song.artist.trim();

/** Named entries sorted by name, the empty name ("Unknown …") last. */
const compareNames = (a: string, b: string): number => {
  if (!a || !b) return a ? -1 : b ? 1 : 0;
  return libraryCollator.compare(a, b);
};

/** Albums (per artist) sorted by album name (unknown album last), then artist; songs inside sorted by title. */
export function groupByAlbum<S extends LibrarySong>(songs: readonly S[]): AlbumGroup<S>[] {
  const groups = new Map<string, AlbumGroup<S>>();
  for (const song of songs) {
    const artist = artistOf(song);
    const album = albumOf(song);
    const key = `${artist.toLowerCase()}\u0000${album.toLowerCase()}`;
    const group = groups.get(key) ?? { key, album, artist, songs: [] };
    group.songs.push(song);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, songs: [...g.songs].sort(byTitle) }))
    .sort((a, b) => compareNames(a.album, b.album) || compareNames(a.artist, b.artist));
}

/** Artists sorted by name (unknown last), each with its albums (unknown album last). */
export function groupByArtist<S extends LibrarySong>(songs: readonly S[]): ArtistGroup<S>[] {
  const artists = new Map<string, ArtistGroup<S>>();
  for (const album of groupByAlbum(songs)) {
    const key = album.artist.toLowerCase();
    const group = artists.get(key) ?? { artist: album.artist, albums: [], songCount: 0 };
    group.albums.push(album);
    group.songCount += album.songs.length;
    artists.set(key, group);
  }
  return [...artists.values()].sort((a, b) => compareNames(a.artist, b.artist));
}

/** Songs whose title, artist or album contain every word of `query` (`queryMatcher`). */
export function filterLibrary<S extends LibrarySong>(songs: readonly S[], query: string): S[] {
  const matches = queryMatcher(query);
  return songs.filter((s) => matches(`${s.title} ${s.artist} ${s.album ?? ''}`));
}

/** The favourites with `songId` in (`on`) or out; keeps the order, a new one goes to the front. */
export const withFavorite = (ids: readonly string[], songId: string, on: boolean): string[] => {
  if (!on) return ids.filter((id) => id !== songId);
  return ids.includes(songId) ? [...ids] : [songId, ...ids];
};

/** The songs of `ids` in that order, skipping ids missing from the library. */
export function songsByIds<S extends LibrarySong>(
  songs: readonly S[],
  ids: readonly string[],
): S[] {
  const byId = new Map(songs.map((s) => [s.id, s]));
  return ids.flatMap((id) => {
    const song = byId.get(id);
    return song ? [song] : [];
  });
}

/** Adds songs not yet in the list (keeps order); returns the same array when nothing changes. */
export function addSongIds(list: readonly string[], add: readonly string[]): readonly string[] {
  const missing = add.filter((id, i) => !list.includes(id) && add.indexOf(id) === i);
  return missing.length ? [...list, ...missing] : list;
}

/** Where a moved song goes: next to another song, not to an index another device may have changed. */
export type SongPlace = { before: string } | { after: string };

/**
 * Moves one song directly before or after another one; the rest keeps its order. Returns the same
 * array when one of the two is not in the list (any more).
 */
export function placeSongId(
  list: readonly string[],
  songId: string,
  place: SongPlace,
): readonly string[] {
  const neighbour = 'before' in place ? place.before : place.after;
  if (songId === neighbour || !list.includes(songId)) return list;
  const next = list.filter((id) => id !== songId);
  const at = next.indexOf(neighbour);
  if (at < 0) return list;
  next.splice('before' in place ? at : at + 1, 0, songId);
  return next;
}

/** One change to the songs of a playlist; it says nothing about the other songs (#1314). */
export type PlaylistSongChange =
  | { type: 'add'; songIds: readonly string[] }
  | { type: 'remove'; songId: string }
  | { type: 'move'; songId: string; place: SongPlace };

/** The list with `change` made; the same array when nothing changes. */
export function changeSongIds(
  list: readonly string[],
  change: PlaylistSongChange,
): readonly string[] {
  switch (change.type) {
    case 'add':
      return addSongIds(list, change.songIds);
    case 'remove':
      return list.includes(change.songId) ? list.filter((id) => id !== change.songId) : list;
    case 'move':
      return placeSongId(list, change.songId, change.place);
  }
}

/** Own playlists first (by name), then the ones others share (by name). */
export const sortPlaylists = (lists: readonly LibraryPlaylist[]): LibraryPlaylist[] =>
  [...lists].sort(
    (a, b) => Number(b.mine) - Number(a.mine) || libraryCollator.compare(a.name, b.name),
  );
