import net from 'node:net';

/** Headers a reverse proxy or tunnel adds; a request carrying one did not come straight from the LAN. */
const PROXY_HEADERS = [
  'forwarded',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-real-ip',
  'cf-connecting-ip',
  'cf-ray',
];

/** The IPv4 form of an IPv4-mapped IPv6 address (`::ffff:192.168.1.5`), else the input. */
export const normalizeAddress = (address: string): string =>
  address.toLowerCase().replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/, '');

/**
 * True for an address a device on the same network (or this machine) connects from: loopback,
 * RFC 1918, link-local, and IPv6 unique-local / link-local. Everything else, including an
 * unknown address, is not local.
 */
export function isLanAddress(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const address = normalizeAddress(raw);
  if (net.isIPv4(address)) {
    const [a, b] = address.split('.').map(Number);
    return (
      a === 127 ||
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254)
    );
  }
  if (net.isIPv6(address)) {
    if (address === '::1') return true;
    const first = parseInt(address.split(':')[0] || '0', 16);
    // fc00::/7 (unique local) and fe80::/10 (link-local)
    return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80;
  }
  return false;
}

/** True when a proxy or tunnel forwarded the request (the socket address is then the proxy's). */
export const isForwarded = (header: (name: string) => string | undefined): boolean =>
  PROXY_HEADERS.some((name) => header(name) !== undefined);
