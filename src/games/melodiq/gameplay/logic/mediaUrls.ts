/**
 * Resolves `filename` next to the `path` query parameter of a song's audio URL.
 * `helperUrl` is the configured helper base (no trailing slash), `pageOrigin` the page origin.
 * Returns undefined when the URL has no `path` parameter; throws on an invalid URL.
 */
export function resolveSiblingMediaUrl(
  audio: string,
  filename: string,
  helperUrl: string,
  pageOrigin: string,
): string | undefined {
  let baseAudioUrl = audio;
  if (!baseAudioUrl.startsWith('http') && !baseAudioUrl.startsWith('/')) {
    baseAudioUrl = `${helperUrl}/${baseAudioUrl}`;
  } else if (baseAudioUrl.startsWith('/')) {
    const base = pageOrigin.includes('3000') ? pageOrigin : helperUrl;
    baseAudioUrl = `${base}${baseAudioUrl}`;
  }

  const url = new URL(baseAudioUrl);
  const pathParam = url.searchParams.get('path');
  if (!pathParam) return undefined;
  const pathParts = pathParam.split('/');
  pathParts[pathParts.length - 1] = filename;
  url.searchParams.set('path', pathParts.join('/'));
  return url.toString();
}

/** Appends the helper `token`, URL-encoded, to a `/media` URL that has none yet (no token: unchanged). */
export function withHelperToken(url: string, token: string): string {
  if (url.includes('/media') && !url.includes('token=') && token) {
    return url + (url.includes('?') ? '&' : '?') + `token=${encodeURIComponent(token)}`;
  }
  return url;
}

/** True for an AVI video, by lower-cased file name or MIME type. */
export function isAviMedia(lowerName: string, type: string): boolean {
  return lowerName.endsWith('.avi') || type.includes('avi') || type === 'video/x-msvideo';
}
