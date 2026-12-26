import { createLogger } from '../logger';
import { decodeNdjsonChunk } from './trackerProtocol';
import { runMessageHandler } from './logic/messageHandlers';
import { isHostHelloFor, movedHostOf } from './logic/messageRouting';
import { clientProbe, encodeLine, type ClientIdentity } from './logic/wireMessages';
import type { TrackerPeer } from './trackerTypes';

const log = createLogger('WebRTCClient');

/**
 * Probes a swarm member found by the tracker (`client_probe`) and listens for its `host_hello`.
 * `onHostFound` runs for every `host_hello` of `partyId`; the caller decides whether to start
 * a connection (it may already have one).
 */
export function probeTrackerPeer(
  trackerPeer: TrackerPeer,
  trackerPeerId: string,
  options: {
    partyId: string | null;
    getIdentity: () => ClientIdentity | undefined;
    onHostFound: () => void;
    /** The host serves another code now (`hostForwarding.ts`). */
    onHostMoved?: (partyId: string) => void;
  },
): void {
  log.debug('Tracker discovered peer, sending client probe...', trackerPeerId);

  const sendProbe = () => {
    if (trackerPeer.connected) {
      try {
        trackerPeer.send(encodeLine(clientProbe(options.partyId, options.getIdentity())));
      } catch (e) {
        console.error('[WebRTCClient] Failed to send client probe:', e);
      }
    }
  };

  if (trackerPeer.connected) {
    sendProbe();
  } else {
    trackerPeer.once('connect', sendProbe);
  }

  const onTrackerDiscoveryData = (data: Uint8Array | string) => {
    for (const message of decodeNdjsonChunk(data)) {
      runMessageHandler('WebRTCClient', message.type, () => {
        // If peer identifies as Host with matching partyId
        if (isHostHelloFor(message, options.partyId)) options.onHostFound();
        const movedTo = movedHostOf(message, options.partyId);
        if (movedTo) options.onHostMoved?.(movedTo);
      });
    }
  };

  trackerPeer.on('data', onTrackerDiscoveryData);
  // An unhandled 'error' event would throw, and the 'close' after it would never come
  trackerPeer.on('error', (e) => {
    log.debug('Tracker peer error:', trackerPeerId, e);
  });
  trackerPeer.once('close', () => {
    trackerPeer.off('data', onTrackerDiscoveryData);
  });
}
