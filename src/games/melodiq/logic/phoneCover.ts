/**
 * Covers a phone can display (#1025). A host song's `cover` is often only valid on the host: a
 * `blob:` object URL of the local library, or the host's own companion URL (`localhost`, an HTTP
 * URL that an HTTPS phone app may not load, a LAN address a phone off the LAN cannot reach).
 * Phones therefore get the small `data:` thumbnail when there is one; the companion URL is only a
 * fallback (the avatar shows its icon when it does not load), a `blob:` URL never leaves the host.
 */
import { createCoverThumbnail } from './coverThumbnail';
import type { CoverSource } from './songStatus';

const isDataUrl = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('data:');

/** The cover to send to phones, or undefined when the host has none a phone could load. */
export function phoneCoverOf(song: CoverSource): string | undefined {
  if (song.hasCover === false) return undefined;
  if (isDataUrl(song.coverThumbnail)) return song.coverThumbnail;
  if (isDataUrl(song.cover)) return song.cover;
  if (typeof song.cover === 'string' && /^https?:\/\//.test(song.cover)) return song.cover;
  return undefined;
}

/** True when the host should make a `data:` thumbnail from the song's cover URL for phones. */
export function needsPhoneThumbnail(song: CoverSource): boolean {
  const cover = phoneCoverOf(song);
  return cover !== undefined && !isDataUrl(cover);
}

/** The song with phone-safe cover fields (`cover` = `phoneCoverOf`, no non-`data:` thumbnail). */
export function withPhoneCover<S extends CoverSource>(song: S, thumbnail?: string): S {
  const cover = isDataUrl(thumbnail) ? thumbnail : phoneCoverOf(song);
  return {
    ...song,
    cover,
    coverThumbnail: isDataUrl(song.coverThumbnail) ? song.coverThumbnail : undefined,
    hasCover: song.hasCover ?? cover !== undefined,
  } as S;
}

/** `withPhoneCover` with the host's cached thumbnail of the song's cover URL, if any. */
export function songForPhone<S extends CoverSource>(song: S): S {
  const cover = phoneCoverOf(song);
  return withPhoneCover(song, cover ? cachedPhoneThumbnail(cover) : undefined);
}

type ThumbnailMaker = (blob: Blob) => Promise<string | undefined>;
type BlobLoader = (url: string) => Promise<Blob>;

const loadBlob: BlobLoader = async (url) => {
  const res = await fetch(url);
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
