/**
 * The health address of a signaling tracker: the same place over HTTP, `wss:` over TLS. A path
 * stays, for a tracker behind a path prefix.
 */
export function trackerHealthUrl(trackerUrl: string): string {
  const url = new URL(trackerUrl.replace(/^ws/i, 'http'));
  return `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, '')}/health`;
}
