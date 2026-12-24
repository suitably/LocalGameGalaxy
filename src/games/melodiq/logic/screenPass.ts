/**
 * The pass of a TV the host invited [ID: LOGIC-MELODIQ-SCREEN-PASS]
 *
 * Anyone who knows the party code can join as a screen, and the code alone must not open the
 * party room (ADR-0009, decision 6). The host's screen link therefore carries this random pass in
 * its `#fragment`, the TV returns it in `TV_READY`, and only a TV with it is sent the room's
 * invite, which contains the room key. Like that key it lives for the host's session.
 */
import { sessionStorageSafe, STORAGE_KEYS } from '../../../lib/storage';
import { toBase64Url } from '../../../modules/sync';

const PASS = /^[\w-]{22}$/;
/** Where the browser keeps no session storage, the pass lives as long as the page. */
let fallback: string | null = null;

/** Host: this session's pass, created on first use. */
export function ensureScreenPass(): string {
  const stored = sessionStorageSafe.get(STORAGE_KEYS.MELODIQ_SCREEN_PASS) ?? fallback;
  if (stored && PASS.test(stored)) return stored;
  const pass = toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
  sessionStorageSafe.set(STORAGE_KEYS.MELODIQ_SCREEN_PASS, pass);
  fallback = pass;
  return pass;
}

/** Host: whether a `TV_READY` payload shows the pass. */
export function hasScreenPass(payload: unknown): boolean {
  if (typeof payload !== 'object' || payload === null) return false;
  return (payload as { pass?: unknown }).pass === ensureScreenPass();
}

/** The screen route with the pass in the fragment, which no web server sees. */
export const withScreenPass = (route: string): string => `${route}#?pass=${ensureScreenPass()}`;

/** TV: the pass in the page's fragment, or null (a link without one). */
export function readScreenPass(hash = window.location.hash): string | null {
  const pass = new URLSearchParams(hash.replace(/^#\??/, '')).get('pass');
  return pass && PASS.test(pass) ? pass : null;
}
