/**
 * Join link for a Gartic Phone room: this app's own address plus the party route.
 * `origin` already holds scheme, host and port, so no host name has to be recognised.
 * @param keyParam the room key as `&key=…` (or `''`), see `roomKeyParam`
 */
export const buildShareUrl = (
  location: Pick<Location, 'origin' | 'pathname'>,
  roomId: string,
  keyParam: string,
): string => `${location.origin}${location.pathname}#/party?room=${roomId}${keyParam}`;
