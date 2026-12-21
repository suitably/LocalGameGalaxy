/**
 * Join data and handshake of the room listener [ID: LOGIC-WEBRTC-DIRECT-JOIN] (ADR-0014 path A)
 *
 * The invite link carries `wd=<address>[,<address>…]:<port>:<certificate hash>`. From that and
 * its own offer the guest builds the listener's answer itself; nothing travels from guest to
 * host before the connection. Protocol: docs/tasks/ROOM-LISTENER.md §2.
 */

const DIRECT_JOIN_PARAM = 'wd';
/** Prefix of the listener's ICE user name; the rest is the guest's own ICE password. */
const HOST_NAME_PREFIX = 'wd1/';

export interface DirectJoin {
  /** IPv4 addresses of the host device, the most likely one first. */
  addresses: string[];
  port: number;
  /** SHA-256 of the listener's certificate, base64url without padding (43 characters). */
  certHash: string;
}

const MAX_ADDRESSES = 4;
const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const CERT_HASH = /^[A-Za-z0-9_-]{43}$/;
const JOIN_VALUE = /^([0-9.,]{7,80}):(\d{1,5}):([A-Za-z0-9_-]{43})$/;

const isPort = (port: number): boolean => Number.isInteger(port) && port > 0 && port < 65536;

/** The value of the `wd` parameter, or null if `join` cannot be expressed. */
export function formatDirectJoin(join: DirectJoin): string | null {
  const addresses = join.addresses.filter((address) => IPV4.test(address)).slice(0, MAX_ADDRESSES);
  if (addresses.length === 0 || !isPort(join.port) || !CERT_HASH.test(join.certHash)) return null;
  return `${addresses.join(',')}:${join.port}:${join.certHash}`;
}

/** Reads a `wd` value; null for anything malformed. */
export function parseDirectJoin(value: string | null | undefined): DirectJoin | null {
  const match = JOIN_VALUE.exec(value ?? '');
  if (!match) return null;
  const addresses = match[1].split(',');
  const port = Number(match[2]);
  if (addresses.length > MAX_ADDRESSES || !addresses.every((a) => IPV4.test(a)) || !isPort(port)) {
    return null;
  }
  return { addresses, port, certHash: match[3] };
}

/** The join data in an opened invite link's parameters, or null. */
export const readDirectJoin = (params: URLSearchParams): DirectJoin | null =>
  parseDirectJoin(params.get(DIRECT_JOIN_PARAM));

/**
 * The invite link with the listener's join data; `shareUrl` already has a fragment query.
 * Unchanged if `join` cannot be expressed.
 */
export function withDirectJoin(shareUrl: string, join: DirectJoin): string {
  const value = formatDirectJoin(join);
  // `,` and `:` are safe in a fragment and keep the QR code small; nothing else needs escaping.
  return value ? `${shareUrl}&${DIRECT_JOIN_PARAM}=${value}` : shareUrl;
}

/** `AA:BB:…` as SDP wants it, from the base64url hash; null if it is not 32 bytes. */
export function fingerprintOf(certHash: string): string | null {
  if (!CERT_HASH.test(certHash)) return null;
  let binary: string;
  try {
    binary = atob(certHash.replace(/-/g, '+').replace(/_/g, '/'));
  } catch {
    return null;
  }
  if (binary.length !== 32) return null;
  return Array.from(binary, (char) =>
    char.charCodeAt(0).toString(16).padStart(2, '0').toUpperCase(),
  ).join(':');
}

/** The ICE password in a local description, or null. */
export const icePasswordOf = (sdp: string): string | null =>
  /^a=ice-pwd:([A-Za-z0-9+/]{22,256})\s*$/m.exec(sdp)?.[1] ?? null;

/**
 * The listener's answer to the guest's own offer `localSdp`. The listener's ICE user name and
 * password are `wd1/<guest's ICE password>`: it reads them from the guest's first packet and so
 * learns the guest's credentials without a message. Null if the offer has no usable password or
 * the join data is malformed.
 */
export function buildListenerAnswer(join: DirectJoin, localSdp: string): string | null {
  const password = icePasswordOf(localSdp);
  const fingerprint = fingerprintOf(join.certHash);
  if (!password || !fingerprint || formatDirectJoin(join) === null) return null;
  const hostName = `${HOST_NAME_PREFIX}${password}`;
  const [first] = join.addresses;
  return [
    'v=0',
    `o=- 0 0 IN IP4 ${first}`,
    's=-',
    't=0 0',
    'a=ice-lite',
    `m=application ${join.port} UDP/DTLS/SCTP webrtc-datachannel`,
    `c=IN IP4 ${first}`,
    'a=mid:0',
    `a=ice-ufrag:${hostName}`,
    `a=ice-pwd:${hostName}`,
    `a=fingerprint:sha-256 ${fingerprint}`,
    'a=setup:passive',
    'a=sctp-port:5000',
    'a=max-message-size:262144',
    ...join.addresses.map(
      (address, index) =>
        `a=candidate:${index + 1} 1 UDP ${2130706431 - index} ${address} ${join.port} typ host`,
    ),
    'a=end-of-candidates',
    '',
  ].join('\r\n');
}
