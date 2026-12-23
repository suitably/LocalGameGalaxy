import { decodeNdjsonChunk } from './trackerProtocol';
import { encodeLine, hostHello } from './logic/wireMessages';
import type { TrackerPeer } from './trackerTypes';

/**
 * Host side of a party code this host no longer uses (#1268): whoever comes there is told the
 * current code (`host_hello` with `movedTo`, again on every `client_probe`) and gets no connection.
 */
export function forwardTrackerPeer(
  trackerPeer: TrackerPeer,
  formerPartyId: string,
  partyId: string,
): void {
  const tell = () => {
    if (!trackerPeer.connected) return;
    try {
      trackerPeer.send(encodeLine(hostHello(formerPartyId, partyId)));
    } catch {
      // The channel closed meanwhile; the phone asks again on its next one
    }
  };
  if (trackerPeer.connected) tell();
  else trackerPeer.once('connect', tell);

  trackerPeer.on('data', (data: Uint8Array | string) => {
    try {
      if (decodeNdjsonChunk(data).some((message) => message.type === 'client_probe')) tell();
    } catch {
      // Not one of our messages
    }
  });
  // An unhandled 'error' event would throw
  trackerPeer.on('error', () => {});
}

/** `href` with its `party` changed from `from` to `to`, or `null` when it is no link of `from`. */
export function movedPartyUrl(href: string, from: string, to: string): string | null {
  const url = new URL(href);
  if (url.searchParams.get('party')?.toUpperCase().trim() !== from.toUpperCase().trim())
    return null;
  url.searchParams.set('party', to);
  return url.toString();
}

/** Phone or TV: opens this page again with the code its host uses now. */
export function followMovedHost(from: string | null, to: string): void {
  const target = from && movedPartyUrl(window.location.href, from, to);
  if (target) window.location.replace(target);
}
