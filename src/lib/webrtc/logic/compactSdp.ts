/**
 * Compact form of a data-channel SDP for the QR handshake [ID: LIB-WEBRTC-COMPACT-SDP] (ADR-0014)
 *
 * A QR code cannot carry a full SDP comfortably (about 560 bytes). Only four things differ between
 * two data-channel-only descriptions: the DTLS fingerprint, the ICE user name and password, and
 * the host candidates. `packHandshake` keeps those (about 95 base64url characters) and `buildSdp`
 * puts them back into a fixed template on the other device.
 *
 * Everything read from a packed string is validated, because it ends up inside an SDP.
 */

interface HandshakeCandidate {
  /** IPv4, IPv6 or an mDNS name (`<uuid>.local`). */
  address: string;
  port: number;
}

export interface HandshakeDescription {
  /** SHA-256 DTLS fingerprint, 64 upper-case hex digits without colons. */
  fingerprint: string;
  ufrag: string;
  pwd: string;
  /** UDP host candidates; may be empty in an answer. */
  candidates: HandshakeCandidate[];
}

const FORMAT_VERSION = 1;
const FINGERPRINT_BYTES = 32;
/** More candidates only make the QR code larger; the first ones are the preferred ones. */
export const MAX_PACKED_CANDIDATES = 4;

const ADDR_IPV4 = 4;
const ADDR_MDNS = 16;
const ADDR_TEXT = 100;
const MAX_TEXT_ADDRESS = 45;

const ICE_CHARS = /^[A-Za-z0-9+/]+$/;
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const MDNS = /^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})\.local$/i;
const IPV6 = /^[0-9a-f:]+$/i;

const isValidUfrag = (v: string) => v.length >= 4 && v.length <= 255 && ICE_CHARS.test(v);
const isValidPwd = (v: string) => v.length >= 22 && v.length <= 255 && ICE_CHARS.test(v);
const isValidPort = (v: number) => Number.isInteger(v) && v > 0 && v <= 65535;

function isValidAddress(address: string): boolean {
  const v4 = IPV4.exec(address);
  if (v4) return v4.slice(1).every((part) => Number(part) <= 255);
  if (MDNS.test(address)) return true;
  return address.includes(':') && address.length <= MAX_TEXT_ADDRESS && IPV6.test(address);
}

function isValid(d: HandshakeDescription): boolean {
  return (
    /^[0-9A-F]{64}$/.test(d.fingerprint) &&
    isValidUfrag(d.ufrag) &&
    isValidPwd(d.pwd) &&
    d.candidates.every((c) => isValidAddress(c.address) && isValidPort(c.port))
  );
}

const hexToBytes = (hex: string): number[] =>
  (hex.match(/../g) ?? []).map((pair) => parseInt(pair, 16));
const bytesToHex = (bytes: ArrayLike<number>): string =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const asciiBytes = (text: string): number[] => Array.from(text, (ch) => ch.charCodeAt(0));
const asciiText = (bytes: ArrayLike<number>): string => String.fromCharCode(...Array.from(bytes));

const toBase64Url = (bytes: number[]): string =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

function fromBase64Url(text: string): number[] | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  try {
    return asciiBytes(atob(text.replace(/-/g, '+').replace(/_/g, '/')));
  } catch {
    return null;
  }
}

/** The handshake data of a local SDP (after ICE gathering), or null if it is not usable. */
export function parseSdp(sdp: string): HandshakeDescription | null {
  const fingerprint = /^a=fingerprint:sha-256 ([0-9A-Fa-f:]+)\s*$/m.exec(sdp)?.[1];
  const ufrag = /^a=ice-ufrag:(\S+)\s*$/m.exec(sdp)?.[1];
  const pwd = /^a=ice-pwd:(\S+)\s*$/m.exec(sdp)?.[1];
  if (!fingerprint || !ufrag || !pwd) return null;
  const candidates: HandshakeCandidate[] = [];
  // a=candidate:<foundation> <component> <transport> <priority> <address> <port> typ <type> …
  for (const m of sdp.matchAll(/^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host\b/gim)) {
    const candidate = { address: m[1].toLowerCase(), port: Number(m[2]) };
    if (isValidAddress(candidate.address) && isValidPort(candidate.port)) {
      candidates.push(candidate);
    }
  }
  const description = {
    fingerprint: fingerprint.replace(/:/g, '').toUpperCase(),
    ufrag,
    pwd,
    candidates,
  };
  return isValid(description) ? description : null;
}

function packAddress(address: string): number[] {
  const v4 = IPV4.exec(address);
  if (v4) return [ADDR_IPV4, ...v4.slice(1).map(Number)];
  const mdns = MDNS.exec(address);
  if (mdns) return [ADDR_MDNS, ...hexToBytes(mdns.slice(1).join(''))];
  return [ADDR_TEXT + address.length, ...asciiBytes(address)];
}

/** Base64url text for a QR code or link fragment; null if the description is not valid. */
export function packHandshake(description: HandshakeDescription): string | null {
  if (!isValid(description)) return null;
  const candidates = description.candidates.slice(0, MAX_PACKED_CANDIDATES);
  const bytes = [
    FORMAT_VERSION,
    ...hexToBytes(description.fingerprint),
    description.ufrag.length,
    ...asciiBytes(description.ufrag),
    description.pwd.length,
    ...asciiBytes(description.pwd),
    candidates.length,
  ];
  for (const { address, port } of candidates) {
    bytes.push(...packAddress(address), port >> 8, port & 0xff);
  }
  return toBase64Url(bytes);
}

/** Reads `count` bytes at `state.at` and advances; null past the end. */
function take(bytes: number[], state: { at: number }, count: number): number[] | null {
  if (count < 0 || state.at + count > bytes.length) return null;
  const part = bytes.slice(state.at, state.at + count);
  state.at += count;
  return part;
}

function unpackAddress(bytes: number[], state: { at: number }): string | null {
  const kind = take(bytes, state, 1)?.[0];
  if (kind === undefined) return null;
  if (kind === ADDR_IPV4) return take(bytes, state, 4)?.join('.') ?? null;
  if (kind === ADDR_MDNS) {
    const raw = take(bytes, state, 16);
    if (!raw) return null;
    const h = bytesToHex(raw);
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}.local`;
  }
  const text = take(bytes, state, kind - ADDR_TEXT);
  return text ? asciiText(text) : null;
}

/** The description in a packed string; null for anything malformed or of an unknown version. */
export function unpackHandshake(packed: string): HandshakeDescription | null {
  const bytes = fromBase64Url(packed);
  if (!bytes || bytes[0] !== FORMAT_VERSION) return null;
  const state = { at: 1 };
  const fingerprint = take(bytes, state, FINGERPRINT_BYTES);
  const ufrag = take(bytes, state, take(bytes, state, 1)?.[0] ?? -1);
  const pwd = take(bytes, state, take(bytes, state, 1)?.[0] ?? -1);
  const count = take(bytes, state, 1)?.[0];
  if (!fingerprint || !ufrag || !pwd || count === undefined || count > MAX_PACKED_CANDIDATES) {
    return null;
  }
  const candidates: HandshakeCandidate[] = [];
  for (let i = 0; i < count; i++) {
    const address = unpackAddress(bytes, state);
    const port = take(bytes, state, 2);
    if (address === null || !port) return null;
    candidates.push({ address, port: (port[0] << 8) | port[1] });
  }
  if (state.at !== bytes.length) return null;
  const description = {
    fingerprint: bytesToHex(fingerprint).toUpperCase(),
    ufrag: asciiText(ufrag),
    pwd: asciiText(pwd),
    candidates,
  };
  return isValid(description) ? description : null;
}

/** Highest priority of a host candidate (type preference 126, local preference 65535). */
const HOST_PRIORITY = 2113937151;

/**
 * A complete data-channel SDP for `setRemoteDescription`. The offerer is `actpass`, the answerer
 * always takes the DTLS client role (`active`), as browsers do when answering.
 */
export function buildSdp(description: HandshakeDescription, type: 'offer' | 'answer'): string {
  const fingerprint = (description.fingerprint.match(/../g) ?? []).join(':');
  const candidates = description.candidates.map(
    ({ address, port }, i) =>
      `a=candidate:${i + 1} 1 udp ${HOST_PRIORITY - i} ${address} ${port} typ host`,
  );
  return [
    'v=0',
    'o=- 1 2 IN IP4 127.0.0.1',
    's=-',
    't=0 0',
    'a=group:BUNDLE 0',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'c=IN IP4 0.0.0.0',
    ...candidates,
    `a=ice-ufrag:${description.ufrag}`,
    `a=ice-pwd:${description.pwd}`,
    `a=fingerprint:sha-256 ${fingerprint}`,
    `a=setup:${type === 'offer' ? 'actpass' : 'active'}`,
    'a=mid:0',
    'a=sctp-port:5000',
    'a=max-message-size:262144',
    '',
  ].join('\r\n');
}
