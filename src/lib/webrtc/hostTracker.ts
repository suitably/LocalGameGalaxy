import Client from 'bittorrent-tracker';
import { createLogger } from '../logger';
import { getIceServers, keepTurnRelayFresh } from './iceServers';
import { filterTrackerUrlsForPage } from './trackerProtocol';
import type { TrackerPeer } from './trackerTypes';
import './rtcPeer'; // tracker peers emit `close` only with its correction

const log = createLogger('WebRTCHostManager');

/**
 * Announces the host on the trackers under one info hash; `onPeer` gets every phone found. The
 * returned function ends it.
 */
export function startHostTracker(options: {
  infoHash: Uint8Array;
  peerId: string;
  trackerUrls: string[];
  onPeer: (peer: TrackerPeer) => void;
  /** A tracker answered the announce. */
  onAnnounced?: () => void;
}): () => void {
  const announce = filterTrackerUrlsForPage(options.trackerUrls);
  log.debug('Using trackers:', announce);
  if (announce.length === 0) {
    console.warn('[WebRTCHostManager] No trackers provided. Connection will not be possible.');
  }

  const client = new Client({
    infoHash: options.infoHash,
    peerId: options.peerId,
    announce,
    port: 0,
    // read again for every peer: the relay credentials change while the host runs
    rtcConfig: {
      get iceServers() {
        return getIceServers();
      },
    },
  });
  client.on('peer', options.onPeer);
  client.on('update', () => options.onAnnounced?.());
  client.on('warning', (err) => {
    log.debug('Tracker warning:', err);
  });
  client.on('error', (err) => {
    console.error('[WebRTCHostManager] Tracker error:', err);
  });
  client.start();
  const stopRelayRefresh = keepTurnRelayFresh();
  return () => {
    stopRelayRefresh();
    client.stop();
    client.destroy();
  };
}
