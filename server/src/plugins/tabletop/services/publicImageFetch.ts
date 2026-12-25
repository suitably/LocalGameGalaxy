import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

/**
 * Downloads from public hosts only (#1535). The URLs come from game files anybody with a key can
 * send, so they must not reach the owner's network or this server. A host name is checked by the
 * addresses it resolves to, in the lookup of the connection itself: a second lookup could answer
 * differently from a check made before it.
 */
const FETCH_TIMEOUT_MS = 30_000;
const MAX_REDIRECTS = 3;

const notPublic = new net.BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10], // provider NAT, also used by VPNs such as Tailscale
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  notPublic.addSubnet(address, prefix, 'ipv4');
}
for (const [address, prefix] of [
  ['::', 96], // unspecified, loopback, IPv4-compatible
  ['64:ff9b:1::', 48], // NAT64 with a local prefix
  ['2002::', 16], // 6to4, holds an IPv4 address
  ['fc00::', 7],
  ['fe80::', 10],
  ['fec0::', 10],
  ['ff00::', 8],
] as const) {
  notPublic.addSubnet(address, prefix, 'ipv6');
}

/** Whether an IP address is one of the public internet: not loopback, private or link-local. */
function isPublicAddress(raw: string): boolean {
  const address = raw.toLowerCase().split('%')[0];
  if (net.isIPv4(address)) return !notPublic.check(address, 'ipv4');
  if (!net.isIPv6(address) || address.startsWith('::ffff:')) return false;
  // NAT64: networks without IPv4 reach every IPv4 host, also private ones, below this prefix
  const nat64 = /^64:ff9b::(?:([0-9a-f]{1,4}):)?([0-9a-f]{1,4})$/.exec(address);
  if (nat64) {
    const [high, low] = [parseInt(nat64[1] ?? '0', 16), parseInt(nat64[2], 16)];
    return isPublicAddress([high >> 8, high & 255, low >> 8, low & 255].join('.'));
  }
  return !address.startsWith('64:ff9b:') && !notPublic.check(address, 'ipv6');
}

/** An http(s) URL that does not name a local host by itself; its name can still resolve to one. */
function isPublicImageUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (net.isIP(host)) return isPublicAddress(host);
  return !(!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local'));
}

type Resolve = (host: string) => Promise<dns.LookupAddress[]>;

const resolveHost: Resolve = (host) => dns.promises.lookup(host, { all: true });

/** `lookup` of a connection that only goes to a host whose addresses are all public. */
const publicLookup =
  (resolve: Resolve): net.LookupFunction =>
  (host, options, callback) => {
    resolve(host).then(
      (all) => {
        const list = options.family ? all.filter((a) => a.family === options.family) : all;
        if (list.length === 0 || !all.every(({ address }) => isPublicAddress(address))) {
          callback(new Error(`${host} has no public address`), '', 0);
        } else if (options.all) callback(null, list);
        else callback(null, list[0].address, list[0].family);
      },
      (err: NodeJS.ErrnoException) => callback(err, '', 0),
    );
  };

interface PublicFile {
  contentType: string;
  bytes: Buffer;
}

function get(url: string, resolve: Resolve, signal: AbortSignal): Promise<http.IncomingMessage> {
  return new Promise((done, failed) => {
    const { get: request } = url.toLowerCase().startsWith('https:') ? https : http;
    request(
      url,
      {
        agent: false, // no connection of somebody else's lookup is used again
        headers: { 'User-Agent': 'LocalGameGalaxy/1.0' },
        lookup: publicLookup(resolve),
        signal,
      },
      done,
    ).on('error', failed);
  });
}

/**
 * The file at a public URL, following up to 3 redirects that also lead to public hosts; null for
 * any other answer than 200 and for a file above `maxBytes`. Rejects when a host cannot be reached
 * or is not public.
 */
async function fetchPublicFile(
  url: string,
  maxBytes: number,
  resolve: Resolve = resolveHost,
): Promise<PublicFile | null> {
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!isPublicImageUrl(current)) return null;
    const res = await get(current, resolve, signal);
    try {
      const { statusCode = 0, headers } = res;
      if (statusCode >= 300 && statusCode < 400 && headers.location) {
        current = new URL(headers.location, current).toString();
        continue;
      }
      if (statusCode !== 200 || Number(headers['content-length'] ?? 0) > maxBytes) return null;
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of res as AsyncIterable<Buffer>) {
        size += chunk.length;
        if (size > maxBytes) return null;
        chunks.push(chunk);
      }
      return { contentType: headers['content-type'] ?? '', bytes: Buffer.concat(chunks) };
    } finally {
      res.destroy();
    }
  }
  return null;
}

/** One object, so that a test can put its own `fetch` in place of the network. */
export const publicImages = {
  fetch: fetchPublicFile,
  isPublicUrl: isPublicImageUrl,
  isPublicAddress,
};
