import type { WireMessage } from './trackerProtocol';

/** Listener for application messages from a phone (heartbeat and `identify` are handled before). */
export type HostMessageListener = (peerId: string, message: WireMessage) => void;

/**
 * The connection to one phone: its own `RtcPeer` data channel, or a phone reached over the
 * party room's star (`logic/lineLink.ts`).
 */
export interface DataPeer {
  readonly connected: boolean;
  /** Bytes given to `send` that are still waiting on this device. */
  readonly bufferSize: number;
  /** Throws if the connection does not take the line (send buffer full). */
  send(line: string): void;
  destroy(): void;
}

/**
 * Base type for a remote peer entry stored in the peers Map.
 * Subclasses extend this to add domain-specific state (e.g., audio processing nodes).
 */
export type RemotePeerBase = {
  /** The connection to this peer. */
  peer: DataPeer;
  /** Unique host-assigned UUID for this peer session. */
  peerId: string;
  /** The connection ID assigned by the Phone during its signaling offer. Used to match tracker signals. */
  connectionId?: string;
  /** Display name sent by the phone during the `identify` handshake. */
  name: string;
  /** Hue value (0-360) for avatar color, sent during handshake. */
  hue?: number;
  /** Persistent device ID the phone claimed and the host accepted (`logic/deviceSecrets.ts`). */
  deviceId?: string;
  /** Certificate its own connection was opened with; none for a phone on the party room's star. */
  certificate?: string;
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
  /**
   * A phone uses `deviceId` that no phone proved before: whatever the game kept for the id (a role)
   * may have been somebody else's and must be forgotten. Called before the peer gets the id.
   */
  onNewDevice?: (deviceId: string) => void;
  onMessage?: HostMessageListener;
  /** A tracker answered the announce: phones can find this host. Repeats with every re-announce. */
  onAnnounced?: () => void;
  createRemotePeer?: (peerId: string, connectionId: string, name: string, peer: DataPeer) => T;
  onPeerCreated?: (peerId: string, peer: T) => void;
  onPeerRemoved?: (peerId: string, peer: T) => void;
}
