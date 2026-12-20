/** Relay URLs that guests on other devices can reach (loopback and invalid URLs cannot). */

export function isShareableRelayUrl(url: string | null | undefined): url is string {
  if (!url || !url.trim()) return false;
  let host: string;
  try {
    host = new URL(url.trim()).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (!host) return false;
  if (host === 'localhost' || host.endsWith('.localhost')) return false;
  if (host === '[::1]' || host === '::1') return false;
  if (/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return false;
  return true;
}

/** The relay URL when it is shareable, otherwise undefined. */
export function shareableRelayUrl(url: string | null | undefined): string | undefined {
  return isShareableRelayUrl(url) ? url : undefined;
}
