/**
 * Companion server (helper) connection settings on this device [ID: LIB-COMPANION-SETTINGS]
 */
import { storage, STORAGE_KEYS } from '../storageCore';

const DEFAULT_HELPER_URL = 'http://localhost:3000';

export function getHelperUrl(): string {
  return storage.get(STORAGE_KEYS.HELPER_URL, DEFAULT_HELPER_URL);
}

/**
 * The companion URL without a trailing slash, for building request URLs. `getHelperUrl` keeps the
 * slash: the connection settings write and re-read the URL on every keystroke.
 */
export function getHelperBaseUrl(): string {
  return getHelperUrl().replace(/\/$/, '');
}

export function setHelperUrl(url: string): void {
  storage.set(STORAGE_KEYS.HELPER_URL, url);
}

export function getHelperToken(): string {
  return storage.get(STORAGE_KEYS.HELPER_TOKEN, '');
}

export function setHelperToken(token: string): void {
  storage.set(STORAGE_KEYS.HELPER_TOKEN, token);
}

const originOf = (url: string): string | null => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

/**
 * Switches to the server at `url`. A token belongs to its server: without a new one the stored
 * token goes when the origin changes, or the next request would hand it to the new address (#1389).
 */
export function setHelperServer(url: string, token?: string): void {
  if (token !== undefined) setHelperToken(token);
  else if (originOf(url) !== originOf(getHelperUrl())) setHelperToken('');
  setHelperUrl(url);
  setHelperActive(true);
}

/**
 * True once a server was entered, paired or linked on this device. The default address with
 * nothing stored for it is only a guess, so a failure there is no fault to report. The setup
 * wizard stores a token before there is a server; that alone does not count.
 */
export function hasStoredServer(): boolean {
  const url = storage.get(STORAGE_KEYS.HELPER_URL);
  return Boolean(url) && (url !== DEFAULT_HELPER_URL || getHelperToken() !== '');
}

export interface CompanionConnection {
  /** Without a trailing slash. */
  url: string;
  token: string;
}

/**
 * The server this device uses; null while none was set up or its use is switched off. Whatever
 * loads data asks this first. Only the server settings try the default address (#2598).
 */
export function companionConnection(): CompanionConnection | null {
  if (!isHelperActive() || !hasStoredServer()) return null;
  return { url: getHelperBaseUrl(), token: getHelperToken() };
}

/** The switch alone, on by default: says nothing about whether there is a server. */
export function isHelperActive(): boolean {
  return storage.get(STORAGE_KEYS.HELPER_ACTIVE) !== 'false';
}

export function setHelperActive(active: boolean): void {
  storage.set(STORAGE_KEYS.HELPER_ACTIVE, active ? 'true' : 'false');
}
