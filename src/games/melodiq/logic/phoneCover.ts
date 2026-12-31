/**
 * Covers a phone can display (#1025). A host song's `cover` is often only valid on the host: a
 * `blob:` object URL of the local library, or the host's own companion URL (`localhost`, an HTTP
 * URL that an HTTPS phone app may not load, a LAN address a phone off the LAN cannot reach).
 * Phones therefore get the small `data:` thumbnail; a public `http(s)` URL is only a fallback (the
 * avatar shows its icon when it does not load). A `blob:` URL and a companion URL, which carries
 * the host's key (#1735), never leave the host.
 */
import { fetchWhole } from '../../../lib/companion/companionRequest';
import { fileTurns } from '../../../lib/companion/fileTurns';
import { createCoverThumbnail } from './coverThumbnail';
import { carriesCompanionKey, withoutCompanionKeys } from './phoneSafeData';
import type { CoverSource } from './songStatus';

const isDataUrl = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('data:');

const isHttpUrl = (value: unknown): value is string =>
  typeof value === 'string' && /^https?:\/\//.test(value);

/** The cover to send to phones, or undefined when the host has none a phone could load. */
export function phoneCoverOf(song: CoverSource): string | undefined {
  if (song.hasCover === false) return undefined;
  if (isDataUrl(song.coverThumbnail)) return song.coverThumbnail;
  if (isDataUrl(song.cover)) return song.cover;
  return isHttpUrl(song.cover) && !carriesCompanionKey(song.cover) ? song.cover : undefined;
}

/**
 * The cover URL the host should make a `data:` thumbnail from for phones, or undefined when it has
 * one or there is no such URL. For the host only: the URL may carry its key.
 */
export function thumbnailSourceOf(song: CoverSource): string | undefined {
  if (song.hasCover === false || isDataUrl(song.coverThumbnail)) return undefined;
  return isHttpUrl(song.cover) ? song.cover : undefined;
}

/** The song with phone-safe cover fields (`cover` = `phoneCoverOf`, no non-`data:` thumbnail). */
export function withPhoneCover<S extends CoverSource>(song: S, thumbnail?: string): S {
  const cover = isDataUrl(thumbnail) ? thumbnail : phoneCoverOf(song);
  return {
    ...song,
    cover,
    coverThumbnail: isDataUrl(song.coverThumbnail) ? song.coverThumbnail : undefined,
    hasCover: song.hasCover ?? Boolean(cover ?? thumbnailSourceOf(song)),
  } as S;
}

/** The host's cached thumbnail of the song's cover URL, else a cover a phone can load. */
function readyPhoneCover(song: CoverSource): string | undefined {
  const source = thumbnailSourceOf(song);
  return (source && cachedPhoneThumbnail(source)) ?? phoneCoverOf(song);
}

/**
 * The cover in the host's song list for phones: a public URL only. A `data:` thumbnail has about
 * 5 KB, for a large library megabytes that hardly anyone looks at, so a phone asks for the covers
 * of the rows on its screen (`useSongCover`, #2270).
 */
export function listedPhoneCover(song: CoverSource): string | undefined {
  const cover = readyPhoneCover(song);
  return isDataUrl(cover) ? undefined : cover;
}

/** `readyPhoneCover`, after making the thumbnail when there is none yet. */
export async function makePhoneCover(song: CoverSource): Promise<string | undefined> {
  const source = thumbnailSourceOf(song);
  return (source && (await phoneThumbnailFromUrl(source))) ?? phoneCoverOf(song);
}

/** The song as phones get it: with its ready cover, without media URLs that carry the host's key. */
export function songForPhone<S extends CoverSource>(song: S): S {
  return withoutCompanionKeys(withPhoneCover(song, readyPhoneCover(song)));
}

type ThumbnailMaker = (blob: Blob) => Promise<string | undefined>;
type BlobLoader = (url: string) => Promise<Blob>;

const inTurn = fileTurns();

const loadBlob: BlobLoader = async (url) => {
  const res = await inTurn(() => fetchWhole(url));
  if (!res.ok) throw new Error(`cover ${res.status}`);
  return res.blob();
};

/** Thumbnails made from cover URLs on the host; `undefined` marks a URL that failed. */
const urlThumbnails = new Map<string, Promise<string | undefined>>();
const readyThumbnails = new Map<string, string>();

/** A `data:` thumbnail already made for this cover URL, if any (no network). */
export const cachedPhoneThumbnail = (url: string): string | undefined => readyThumbnails.get(url);

/**
 * Host only: loads a cover URL the host can reach (its companion) and makes a `data:` thumbnail
 * that travels to phones over the data channel. Cached per URL; a failure resolves to undefined.
 */
export function phoneThumbnailFromUrl(
  url: string,
  makeThumbnail: ThumbnailMaker = createCoverThumbnail,
  load: BlobLoader = loadBlob,
): Promise<string | undefined> {
  let pending = urlThumbnails.get(url);
  if (!pending) {
    pending = load(url)
      .then(makeThumbnail)
      .catch(() => undefined)
      .then((thumb) => {
        if (thumb) readyThumbnails.set(url, thumb);
        else urlThumbnails.delete(url); // try again on the next request
        return thumb;
      });
    urlThumbnails.set(url, pending);
  }
  return pending;
}
