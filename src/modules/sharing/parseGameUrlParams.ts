/**
 * Unified Game URL Parameter Parser [ID: MODULES-SHARING-URLPARAMS]
 *
 * Extracts query parameters from both standard search queries (`?foo=bar`)
 * and HashRouter locations (`#/game/guessart?foo=bar`), supporting seamless
 * deep-linking in SPA environments.
 */

export function parseGameUrlParams(
  search = typeof window !== 'undefined' ? window.location.search : '',
  hash = typeof window !== 'undefined' ? window.location.hash : '',
): URLSearchParams {
  const hashQuery = hash.includes('?') ? hash.substring(hash.indexOf('?')) : '';
  const params = new URLSearchParams(hashQuery);
  // Page query wins on conflicts; hash-route params stay readable next to e.g. `?utm_…`.
  new URLSearchParams(search).forEach((value, key) => params.set(key, value));
  return params;
}

/**
 * Removes the query from the address bar, also one inside a hash route, without a reload.
 */
export function cleanWindowUrlQuery(): void {
  if (typeof window === 'undefined' || !window.history?.replaceState) return;
  const cleanHash = window.location.hash.split('?')[0];
  const cleanPath = window.location.pathname + cleanHash;
  window.history.replaceState({}, document.title, cleanPath);
}
