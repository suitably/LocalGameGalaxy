/**
 * Addresses of this server's images inside a stored game (#2291).
 *
 * `…/tabletop/media?path=…&token=…` carries the key of whoever loaded the game, and older apps
 * stored it that way. A stored game never keeps a key, and nobody gets the key of somebody else:
 * keys are dropped when a game is stored and when a stored one is read, and a client gets the
 * addresses with this server's current address and its own key.
 *
 * All functions work on JSON text, so an address ends at a quote, a backslash or white space. The
 * length limit keeps the search fast in a game made of nothing but `http://`.
 */
const MEDIA_ADDRESS = /https?:\/\/[^"\\\s?#]{1,300}\/tabletop\/media\?([^"\\\s]*)/g;
const PROXY_ADDRESS = /https?:\/\/[^"\\\s?#]{1,300}\/tabletop\/proxy-image\?([^"\\\s]*)/g;

/** The game without keys; an address of the image proxy becomes that of the image itself. */
export const withoutMediaKeys = (json: string): string =>
  json
    .replace(PROXY_ADDRESS, (_match, query: string) =>
      JSON.stringify(new URLSearchParams(query).get('url') ?? '').slice(1, -1),
    )
    .replace(MEDIA_ADDRESS, (match) => match.replace(/([?&]token=)[^&]*/g, '$1'));

/** Where a client reaches this server, and its own key. */
export interface MediaClient {
  baseUrl: string;
  token: string;
}

export const clientMediaUrl = ({ baseUrl, token }: MediaClient, filePath: string): string =>
  `${baseUrl}/tabletop/media?path=${encodeURIComponent(filePath)}&token=${encodeURIComponent(token)}`;

/**
 * The game as `client` can show it. The host is replaced too: the key of the client must not go to
 * whatever address a stored game names.
 */
export const withClientMedia = (json: string, client: MediaClient): string =>
  withoutMediaKeys(json).replace(MEDIA_ADDRESS, (match, query: string) => {
    const filePath = new URLSearchParams(query).get('path');
    return filePath ? clientMediaUrl(client, filePath) : match;
  });
