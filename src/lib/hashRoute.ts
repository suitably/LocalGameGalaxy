/**
 * Links with the route in the fragment, opened at the site root [ID: LOGIC-HASH-ROUTE]
 *
 * Invite links look like `https://host/#/party?room=…&key=…`: the parameters stay in the fragment
 * because the room key must never reach a web server (ADR 0009). The app routes by path, so
 * without this such a link shows the hub.
 */
interface LinkLocation {
  pathname: string;
  search: string;
  hash: string;
}

/**
 * The location to open instead, or null when the fragment names no known page. Only the path
 * changes; the fragment stays, as its parameters are read from there (`parseGameUrlParams`).
 */
export function hashRouteTarget(
  { pathname, search, hash }: LinkLocation,
  isKnownPage: (path: string) => boolean,
): LinkLocation | null {
  if (pathname !== '/' || !hash.startsWith('#/')) return null;
  const path = hash.slice(1).split('?')[0];
  return isKnownPage(path) ? { pathname: path, search, hash } : null;
}

/**
 * The full route of `location`, to come back to it later. An invite link keeps the room and its
 * key in the fragment; without it `/party` opens a room of this device's own (#1580).
 */
export const returnRoute = ({ pathname, search, hash }: LinkLocation): string =>
  pathname + search + hash;
