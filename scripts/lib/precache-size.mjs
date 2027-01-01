/**
 * What the service worker of a build downloads on the first visit [ID: SCRIPT-PRECACHE-SIZE] (#2597).
 */

/**
 * The files `workbox-build` wrote into the service worker, each once.
 *
 * @param {string} serviceWorker content of `dist/sw.js`
 * @returns {string[]}
 */
export function precachedFiles(serviceWorker) {
  const list = /precacheAndRoute\(\s*\[((?:\s*\{[^{}]*\},?)*)\s*\]/.exec(serviceWorker)?.[1] ?? '';
  return [
    ...new Set([...list.matchAll(/["']?url["']?:\s*["']([^"']+)["']/g)].map(([, url]) => url)),
  ];
}

/**
 * @param {{ name: string, bytes: number }[]} files
 * @param {number} limit bytes
 * @returns {{ total: number, tooLarge: boolean, largest: { name: string, bytes: number }[] }}
 */
export function judgePrecache(files, limit) {
  const total = files.reduce((sum, { bytes }) => sum + bytes, 0);
  const largest = files.toSorted((a, b) => b.bytes - a.bytes).slice(0, 10);
  return { total, tooLarge: total > limit, largest };
}
