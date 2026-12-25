/**
 * Connection links of the companion server [ID: LIB-COMPANION-SETUP-LINK]
 *
 * `https://app/#serverUrl=…&token=…` connects a device to a server. The values stay in the
 * fragment, so the key never reaches the web host of the app (#1586, as the room keys of ADR 0009).
 * Links from before that carry them in the query and still work.
 *
 * Anyone can make such a link, so it changes nothing by itself: `planServerSetup` says whether the
 * user has to agree first (#1389).
 */
import { normalizeServerUrl } from '../url/safeUrl';
import { getHelperUrl, hasStoredServer, setHelperServer } from './companionSettings';
import { notifyCompanionSettingsChanged } from './companionSettingsEvents';
import { isLoopbackUrl } from './serverPairing';

export interface ServerSetup {
  serverUrl: string;
  token?: string;
}

/** Names of the values; the ones after the first are read in old links only. */
const SERVER_KEYS = ['serverUrl', 'helperUrl'] as const;
const TOKEN_KEYS = ['token', 'apiKey'] as const;

const firstOf = (params: URLSearchParams, keys: readonly string[]): string | undefined =>
  keys.map((key) => params.get(key)?.trim()).find(Boolean);

/** `#a=b` as parameters; a route in the fragment (`#/party?room=…`) has none of ours. */
const fragmentParams = (hash: string): URLSearchParams =>
  new URLSearchParams(hash.startsWith('#/') ? '' : hash.slice(1));

/** The link for another device; opens the app at `webAppUrl` and offers the server there. */
export function buildSetupLink(webAppUrl: string, { serverUrl, token }: ServerSetup): string {
  const values = new URLSearchParams({ serverUrl: serverUrl.trim().replace(/\/+$/, '') });
  if (token) values.set('token', token);
  return `${webAppUrl.trim().replace(/\/+$/, '')}/#${values}`;
}

interface LinkParts {
  search: string;
  hash: string;
}

/** The setup values of a link as they are, unchecked, and where they stand. */
export function readSetupValues({ search, hash }: LinkParts) {
  const fragment = fragmentParams(hash);
  const inFragment = firstOf(fragment, SERVER_KEYS) !== undefined;
  const source = inFragment ? fragment : new URLSearchParams(search);
  return {
    address: firstOf(source, SERVER_KEYS),
    token: firstOf(source, TOKEN_KEYS),
    source,
    inFragment,
  };
}

export interface TakenSetup {
  /** Null when the link's address is not a plain http(s) URL. */
  setup: ServerSetup | null;
  /** The location without the setup, to replace the current one: the key must not stay in it. */
  rest: LinkParts;
}

/**
 * The server setup in a location, or null when it carries none. A token alone belongs to the
 * server this device already uses.
 */
export function takeServerSetup({ search, hash }: LinkParts): TakenSetup | null {
  const { address, token, source, inFragment } = readSetupValues({ search, hash });
  if (!address && !token) return null;

  const serverUrl = normalizeServerUrl(address ?? getHelperUrl());
  [...SERVER_KEYS, ...TOKEN_KEYS].forEach((key) => source.delete(key));
  const rest = source.toString();
  return {
    setup: serverUrl ? { serverUrl, ...(token && { token }) } : null,
    rest: inFragment ? { search, hash: rest && `#${rest}` } : { search: rest && `?${rest}`, hash },
  };
}

/**
 * Whether a link's server may be stored at once: the one this device already uses, or one on this
 * very device (as for a pairing link). For any other the user has to agree first.
 */
export function planServerSetup({ serverUrl }: ServerSetup): 'apply' | 'confirm' {
  const known = hasStoredServer() && normalizeServerUrl(getHelperUrl()) === serverUrl;
  return known || isLoopbackUrl(serverUrl) ? 'apply' : 'confirm';
}

/** Stores the link's server as this device's companion connection and tells open views. */
export function applyServerSetup({ serverUrl, token }: ServerSetup): void {
  setHelperServer(serverUrl, token);
  window.dispatchEvent(new Event('server_connection_updated'));
  notifyCompanionSettingsChanged();
}
