/**
 * Addresses of another host's TLS port, as `host:port`. The fingerprint decides who answers, so
 * any address may be used: LAN, VPN or a forwarded port (ADR-0015 decision 4).
 */

/** `host:port` from a host name, an address or a URL; null when it is none. */
export function linkAddress(input: string, defaultPort: number): string | null {
  const bare = input
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
    .replace(/\/+$/, '');
  if (!bare || /[\s/?#@]/.test(bare)) return null;
  // an IPv6 address without brackets carries no port
  const hostPort = !bare.startsWith('[') && bare.split(':').length > 2 ? `[${bare}]` : bare;
  try {
    const url = new URL(`tcp://${hostPort}`);
    if (!url.hostname) return null;
    return `${url.hostname}:${url.port || defaultPort}`;
  } catch {
    return null;
  }
}

/** The host part of an address, brackets kept. */
export const hostOf = (address: string): string => address.replace(/:\d+$/, '');
