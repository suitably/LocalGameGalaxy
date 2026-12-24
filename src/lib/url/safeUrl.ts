/**
 * URL allow-lists for values that come from outside the app (page URL, peer messages, settings
 * fields) before they are stored or handed to the DOM.
 */

const SERVER_PROTOCOLS = new Set(['http:', 'https:']);
const MEDIA_PROTOCOLS = new Set(['http:', 'https:', 'blob:']);

/**
 * A companion server base URL from an untrusted source: `http(s)://host[:port][/path]` without a
 * trailing slash. Null for anything else (other schemes, embedded credentials, unparsable text).
 * Query and fragment are dropped: a base URL has neither.
 */
export function normalizeServerUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return null;
  }
  if (!SERVER_PROTOCOLS.has(parsed.protocol)) return null;
  if (!parsed.hostname || parsed.username || parsed.password) return null;
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
}

/** An absolute `http(s)` link from an untrusted source, with its query and fragment, else null. */
export function safeHttpLink(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw.trim());
    const isPlain = !parsed.username && !parsed.password;
    return SERVER_PROTOCOLS.has(parsed.protocol) && isPlain ? parsed.href : null;
  } catch {
    return null;
  }
}

/**
 * The `src` for an `<audio>` / `<video>` element: the absolute URL when it is `http:`, `https:`
 * or `blob:` (relative URLs resolve against `base`), else undefined so the element gets no source.
 */
export function safeMediaSrc(
  src: string | null | undefined,
  base: string = typeof window !== 'undefined' ? window.location.href : 'http://localhost/',
): string | undefined {
  if (!src) return undefined;
  try {
    const parsed = new URL(src, base);
    return MEDIA_PROTOCOLS.has(parsed.protocol) ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}
