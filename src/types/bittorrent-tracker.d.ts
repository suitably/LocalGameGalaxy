declare module 'bittorrent-tracker' {
  import type Peer from '@thaunknown/simple-peer/lite.js';

  namespace Client {
    interface ClientOptions {
      infoHash: Buffer | string | Uint8Array;
      peerId: Buffer | string;
      announce: string[];
      port?: number;
      /** Peers requested per announce. */
      numWant?: number;
      /** Configuration of the WebRTC peers the WebSocket tracker creates. */
      rtcConfig?: RTCConfiguration;
    }

    /**
     * A tracker peer (corrected in `rtcPeer.ts`): the `@thaunknown/simple-peer` the WebSocket tracker creates per swarm member. Its
     * id fields vary by version; the `_`-prefixed slots are bookkeeping set by this app.
     */
    interface TrackerPeer extends Peer {
      id?: string;
      _id?: string;
      channelName?: string;
      /** The data peer negotiated over this tracker channel (host side). */
      _audioPeerInstance?: Peer;
      /** Connection id of the offer currently negotiated over this tracker channel (host side). */
      _currentConnectionId?: string;
    }
  }

  class Client {
    constructor(options: Client.ClientOptions);
    readonly peerId: string;
    start(): void;
    stop(): void;
    update(): void;
    destroy(): void;
    on(event: 'peer', listener: (peer: Client.TrackerPeer) => void): this;
    on(event: 'warning' | 'error', listener: (err: Error) => void): this;
    on(event: string, listener: (...args: never[]) => void): this;
    once(event: string, listener: (...args: never[]) => void): this;
    off(event: string, listener: (...args: never[]) => void): this;
  }

  export = Client;
}

/** The tracker client's WebSocket part; only the tests use it, to get a peer the way it makes them. */
declare module 'bittorrent-tracker/websocket-tracker' {
  import type Peer from '@thaunknown/simple-peer/lite.js';
  import type { PeerOptions } from '@thaunknown/simple-peer/lite.js';

  export default class WebSocketTracker {
    client: { emit: (event: string, ...args: unknown[]) => boolean };
    _createPeer(this: Pick<WebSocketTracker, 'client'>, opts?: PeerOptions): Peer;
  }
}
