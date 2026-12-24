/**
 * What a person types or pastes to connect a companion server [ID: LIB-COMPANION-ADDRESS]
 */
import { normalizeServerUrl } from '../url/safeUrl';
import { parsePairingParams, type PairingRequest } from './serverPairing';

export type ServerInput =
  /** The one-time link the server prints. */
  | { kind: 'pairing'; request: PairingRequest }
  /** An address, or a connection link that also carries the token. */
  | { kind: 'address'; url: string; token?: string }
  | { kind: 'invalid' };

/** Names of the home network and bare IP addresses: their servers speak plain http. */
const LOCAL_HOST =
  /^(\d{1,3}(\.\d{1,3}){3}|\[[\da-f:.]+\]|[^.:/]+|[^:/]+\.(local|lan|home|internal|box))(?=[:/?]|$)/i;

function withScheme(text: string): string {
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(text)) return text;
  return `${LOCAL_HOST.test(text) ? 'http' : 'https'}://${text}`;
}

/** Reads the address field: pairing link, connection link (`?serverUrl=…&token=…`) or address. */
export function parseServerInput(text: string): ServerInput {
  let link: URL;
  try {
    link = new URL(withScheme(text.trim()));
  } catch {
    return { kind: 'invalid' };
  }
  const { searchParams } = link;
  const request = parsePairingParams(searchParams);
  if (request) return { kind: 'pairing', request };

  const token = searchParams.get('token')?.trim() || undefined;
  const url = normalizeServerUrl(searchParams.get('serverUrl') ?? link.href);
  return url ? { kind: 'address', url, ...(token && { token }) } : { kind: 'invalid' };
}

/** Short name of a server for a status line: its host name or IP address. */
export function serverHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}
