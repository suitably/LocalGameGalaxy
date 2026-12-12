import { createLogger } from '../logger';
import { decodeNdjsonChunk, type WireMessage } from './trackerProtocol';
import { asWrappedSignal, isTrackerIdentify, trackerPeerKey } from './logic/messageRouting';
import { encodeLine, hostHello, type WrappedSignal } from './logic/wireMessages';
import type { TrackerPeer } from './trackerTypes';

const log = createLogger('WebRTCHostManager');

/** What the host does with the messages of a tracker channel (the manager implements these). */
export interface TrackerChannelHandlers {
  partyId: string;
  /** Subclass hook: return true when the message was handled. */
  handleCustomMessage: (message: WireMessage, trackerPeer: TrackerPeer) => boolean;
  /** A phone's `identify` that names its connection on this channel. */
  onIdentify: (trackerPeer: TrackerPeer, message: WireMessage) => void;
  /** A `{connectionId, signal}` negotiation message. */
  onSignal: (trackerPeer: TrackerPeer, wrapped: WrappedSignal) => void;
}

/**
 * Serves one tracker channel (channel 1 in `WebRTCHostManager`): greets the phone with
 * `host_hello` (again on every `client_probe`) and routes what it sends back.
 */
export function attachTrackerChannel(
  trackerPeer: TrackerPeer,
  handlers: TrackerChannelHandlers,
): void {
  log.debug('Tracker peer found. Sending host_hello...', trackerPeerKey(trackerPeer));

  const sendHostHello = () => {
    if (trackerPeer.connected) {
      try {
        trackerPeer.send(encodeLine(hostHello(handlers.partyId)));
      } catch (e) {
        console.error('[WebRTCHostManager] Failed to send host_hello:', e);
      }
    }
  };

  if (trackerPeer.connected) {
    sendHostHello();
  } else {
    trackerPeer.once('connect', sendHostHello);
  }

  const onData = (data: Uint8Array | string) => {
    try {
      const messages = decodeNdjsonChunk(data, (line, e) =>
        console.error('[WebRTCHostManager] Failed to parse individual signal chunk:', line, e),
      );
      for (const message of messages) {
        try {
          if (message.type === 'client_probe') {
            sendHostHello();
            continue;
          }

          if (isTrackerIdentify(message)) {
            handlers.onIdentify(trackerPeer, message);
            continue;
          }

          // Give subclasses a chance to process tracker messages
          if (handlers.handleCustomMessage(message, trackerPeer)) {
            continue; // handled; later messages of the same chunk still count
          }

          const wrapped = asWrappedSignal(message);
          if (wrapped) handlers.onSignal(trackerPeer, wrapped);
        } catch (e) {
          console.error('[WebRTCHostManager] Failed to handle signal message:', message, e);
        }
      }
    } catch (e) {
      console.error('[WebRTCHostManager] Failed to process received data:', e);
    }
  };
  trackerPeer.on('data', onData);

  // An unhandled 'error' event would throw; the 'close' that follows does the cleanup
  trackerPeer.on('error', (e) => {
    console.warn('[WebRTCHostManager] Tracker peer error:', e);
  });

  trackerPeer.on('close', () => {
    const audioPeer = trackerPeer._audioPeerInstance;
    if (audioPeer && !audioPeer.connected && !audioPeer.destroyed) {
      audioPeer.destroy();
      delete trackerPeer._audioPeerInstance;
    }
    delete trackerPeer._currentConnectionId;
    trackerPeer.off('data', onData);
  });
}
