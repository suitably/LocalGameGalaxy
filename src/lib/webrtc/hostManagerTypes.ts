import type SimplePeer from 'simple-peer';
import type { WireMessage } from './trackerProtocol';

/** Listener for application messages from a phone (heartbeat and `identify` are handled before). */
export type HostMessageListener = (peerId: string, message: WireMessage) => void;

/**
 * Base type for a remote peer entry stored in the peers Map.
 * Subclasses extend this to add domain-specific state (e.g., audio processing nodes).
 */
export type RemotePeerBase = {
  /** The SimplePeer WebRTC connection instance for this peer. */
  peer: SimplePeer.Instance;
  /** Unique host-assigned UUID for this peer session. */
  peerId: string;
  /** The connection ID assigned by the Phone during its signaling offer. Used to match tracker signals. */
  connectionId?: string;
  /** Display name sent by the phone during the `identify` handshake. */
  name: string;
  /** Hue value (0-360) for avatar color, sent during handshake. */
  hue?: number;
  /** Persistent device ID sent by the phone for reconnection handling. */
  deviceId?: string;
};

/** Callback hooks for peer lifecycle events. Use these to update React state from outside the manager. */
export interface WebRTCHostManagerCallbacks<T extends RemotePeerBase> {
  onPeerConnected?: (
    peerId: string,
    name: string,
    hue?: number,
    connectionId?: string,
    deviceId?: string,
  ) => void;
  onPeerDisconnected?: (peerId: string) => void;
  onPeerUpdated?: (
    peerId: string,
    name: string,
    hue?: number,
    connectionId?: string,
    deviceId?: string,
  ) => void;
  onMessage?: HostMessageListener;
  onStream?: (peerId: string, stream: MediaStream) => void;
  createRemotePeer?: (
    peerId: string,
    connectionId: string,
    name: string,
    peer: SimplePeer.Instance,
  ) => T;
  onPeerCreated?: (peerId: string, peer: T) => void;
  onPeerRemoved?: (peerId: string, peer: T) => void;
}
