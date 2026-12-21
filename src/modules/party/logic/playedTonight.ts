/**
 * "Played tonight" (ADR-0015 decision 3): what the hosts of a room used, as recipes. A recipe
 * names an item and where it can be fetched again; it never carries media. Ids are built from
 * the content's own names, not from a server's ids, so two hosts name the same item alike.
 *
 * Sources follow what the companion server really stores (read 2026-12-21):
 * - A song downloaded on the server carries `source` (`usdbId`, `youtubeUrl`) from its
 *   `song.json`; that is the exact source. Older and hand-copied songs have none: they have
 *   title and artist, and their `#VIDEO` header may be a stream URL, so a karaoke song can be
 *   searched on USDB again. A song with nothing of that can only be copied from the other host
 *   (library share).
 * - A stored Workshop game carries `workshopId`; any other tabletop game is own content.
 */

export type PlayedSource =
  /** The exact USDB song the server downloaded. */
  | { type: 'usdb'; usdbId: string }
  /** Search USDB for artist and title (needs the fetching server's own USDB account). */
  | { type: 'usdb-search'; artist: string; title: string }
  /** The stream URL from the song's `#VIDEO` header. */
  | { type: 'video-url'; url: string }
  /** A Steam Workshop item, imported again on the fetching device. */
  | { type: 'workshop'; workshopId: string };

interface PlayedBase {
  /** Same content, same id on every host (see the `*Id` helpers). */
  id: string;
  /** When the item was first used (ms). */
  addedAt: number;
  /** Device id of the host that added it. */
  addedBy: string;
  /** Higher wins when two hosts hold the same id; 0 for items that never change. */
  version: number;
}

export interface PlayedSong extends PlayedBase {
  type: 'song';
  title: string;
  artist: string;
  sources: PlayedSource[];
}

export interface PlayedTabletopGame extends PlayedBase {
  type: 'tabletop';
  name: string;
  author: string | null;
  sources: PlayedSource[];
}

export interface PlayedPlaylist extends PlayedBase {
  type: 'playlist';
  name: string;
  /** Ids of `PlayedSong` items, in playlist order. */
  songIds: string[];
}

export interface PlayedScore extends PlayedBase {
  type: 'score';
  /** Catalogue id of the game that was played. */
  gameId: string;
  /** Final points per player name. */
  scores: Record<string, number>;
}

export type PlayedItem = PlayedSong | PlayedTabletopGame | PlayedPlaylist | PlayedScore;
export type PlayedItemType = PlayedItem['type'];

/** Who adds an item and when; the same for every builder. */
export interface PlayedStamp {
  addedAt: number;
  addedBy: string;
}

/** Lower case, Unicode-normalised, single spaces: names that differ only in spelling details match. */
export const normalizeName = (value: string): string =>
  value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

// `|` separates the parts of an id, so it is taken out of the names
const part = (value: string): string => normalizeName(value).replace(/\|/g, '/');

export const songId = (artist: string, title: string): string =>
  `song:${part(artist)}|${part(title)}`;

export const tabletopId = (game: {
  name: string;
  author?: string | null;
  workshopId?: string | null;
}) =>
  game.workshopId
    ? `tabletop:workshop:${game.workshopId}`
    : `tabletop:own:${part(game.author ?? '')}|${part(game.name)}`;

export const playlistId = (name: string): string => `playlist:${part(name)}`;

const isHttpUrl = (value: unknown): value is string =>
  typeof value === 'string' && /^https?:\/\//i.test(value);

/** The song fields a recipe needs (a subset of the server's song). */
export interface SongInput {
  title: string;
  artist: string;
  /** `#VIDEO`: a local path or a stream URL. */
  video?: string | null;
  /** True when the song has a karaoke `.txt` (then USDB may have it). */
  karaoke?: boolean;
  /** Where the server's download fetched the song from (`song.json`). */
  source?: { usdbId?: string; youtubeUrl?: string } | null;
}

export function songRecipe(song: SongInput, stamp: PlayedStamp): PlayedSong {
  // best first: the exact USDB song, then a search, then the video addresses
  const sources: PlayedSource[] = [];
  if (song.source?.usdbId) sources.push({ type: 'usdb', usdbId: song.source.usdbId });
  if (song.karaoke !== false) {
    sources.push({ type: 'usdb-search', artist: song.artist.trim(), title: song.title.trim() });
  }
  const urls = [song.source?.youtubeUrl, song.video].filter(isHttpUrl);
  for (const url of new Set(urls)) sources.push({ type: 'video-url', url });
  return {
    type: 'song',
    id: songId(song.artist, song.title),
    title: song.title.trim(),
    artist: song.artist.trim(),
    sources,
    version: 0,
    ...stamp,
  };
}

/** The tabletop fields a recipe needs (server game entry plus `workshopId` from the game JSON). */
export interface TabletopInput {
  name: string;
  author?: string | null;
  workshopId?: string | null;
  /** Last change of the definition (ms); the newer definition wins a merge. */
  updatedAt?: number;
}

export function tabletopRecipe(game: TabletopInput, stamp: PlayedStamp): PlayedTabletopGame {
  return {
    type: 'tabletop',
    id: tabletopId(game),
    name: game.name.trim(),
    author: game.author?.trim() || null,
    sources: game.workshopId ? [{ type: 'workshop', workshopId: game.workshopId }] : [],
    version: game.updatedAt ?? 0,
    ...stamp,
  };
}

/** A playlist as it is now: a later snapshot (`stamp.addedAt`) replaces an earlier one. */
export function playlistRecipe(
  name: string,
  songs: Pick<SongInput, 'artist' | 'title'>[],
  stamp: PlayedStamp,
): PlayedPlaylist {
  const songIds = [...new Set(songs.map((s) => songId(s.artist, s.title)))];
  return {
    type: 'playlist',
    id: playlistId(name),
    name: name.trim(),
    songIds,
    version: stamp.addedAt,
    ...stamp,
  };
}

/** One finished round; every round is its own item. */
export function scoreRecipe(
  gameId: string,
  scores: Record<string, number>,
  stamp: PlayedStamp,
): PlayedScore {
  return {
    type: 'score',
    id: `score:${gameId}:${stamp.addedAt}:${stamp.addedBy}`,
    gameId,
    scores: { ...scores },
    version: 0,
    ...stamp,
  };
}

/**
 * How a host gets an item into its own backend (ADR-0015 decision 3):
 * `source` — its server fetches it from the original source; `own` — own content, copied
 * directly; `share` — no source is known, only a file copy from the other host remains.
 */
export type Acquisition = 'source' | 'own' | 'share';

export function acquisitionOf(item: PlayedItem): Acquisition {
  if (item.type === 'playlist' || item.type === 'score') return 'own';
  if (item.sources.length > 0) return 'source';
  return item.type === 'tabletop' ? 'own' : 'share';
}
