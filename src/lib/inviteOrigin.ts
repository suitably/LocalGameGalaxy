/**
 * The address invite links start with [ID: LIB-INVITE-ORIGIN] (#1268)
 *
 * Normally this app's own address (`shareOrigin`). Settings > Connectivity can replace it when
 * other devices cannot open that one, e.g. an app served on `localhost`.
 */
import { shareOrigin } from './secondScreen';
import { storage, STORAGE_KEYS } from './storage';

const originOf = (value: string): string | null => {
  try {
    const url = new URL(value.trim());
    return /^https?:$/.test(url.protocol) ? url.origin : null;
  } catch {
    return null;
  }
};

const isLoopback = (origin: string) =>
  /^(localhost|127(\.\d+){3}|\[::1\])$/.test(new URL(origin).hostname);

/** The address the user set, or `''`. */
export function getCustomInviteOrigin(): string {
  // Until #1268 the default was stored here as well: a loopback address is never a choice.
  const origin = originOf(storage.get(STORAGE_KEYS.MELODIQ_HOST_BASE_URL) ?? '');
  return origin && !isLoopback(origin) && origin !== shareOrigin() ? origin : '';
}

/** Stores the address; anything that is no web address goes back to the default. */
export function setCustomInviteOrigin(value: string): void {
  const origin = originOf(value);
  if (origin) storage.set(STORAGE_KEYS.MELODIQ_HOST_BASE_URL, origin);
  else storage.remove(STORAGE_KEYS.MELODIQ_HOST_BASE_URL);
}

export const inviteOrigin = (): string => getCustomInviteOrigin() || shareOrigin();
