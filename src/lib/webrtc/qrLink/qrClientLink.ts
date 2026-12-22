/**
 * Guest side of the QR-signaled WebRTC star [ID: LIB-WEBRTC-QR-CLIENT-LINK] (ADR-0014 path B)
 *
 * `answer(packedOffer)` takes the host's offer from the scanned QR code and returns the packed
 * answer to show as a QR code. Once the host has applied it the channel opens.
 *
 * The object has the shape `createClientPeerTransport` needs (`PeerClientLike` in
 * `src/modules/room-game/peerTransport.ts`).
 */
import { buildSdp, packHandshake, unpackHandshake } from '../logic/compactSdp';
import { createLogger } from '../../logger';
import {
  DEFAULT_GATHER_TIMING,
  createLanPeerConnection,
  describeLocal,
  createMessageReader,
  sendJson,
  watchConnectionLost,
  type DataChannelLike,
  type GatherTiming,
  type PeerConnectionFactory,
  type PeerConnectionLike,
  type QrIdentifyMessage,
} from './peerConnectionLike';

const log = createLogger('QrClientLink');

/** `idle`: no offer answered yet; `connecting`: answer created, waiting for the host. */
export type QrClientState = 'idle' | 'connecting' | 'open' | 'closed';

export interface QrClientLinkOptions {
  /** The id the host addresses this guest by (its player id). */
  deviceId: string;
  createPeer?: PeerConnectionFactory;
  gatherTiming?: GatherTiming;
}

const channelOf = (event: Event): DataChannelLike | null =>
  'channel' in event && typeof event.channel === 'object' && event.channel !== null
    ? (event.channel as DataChannelLike)
    : null;

export class QrClientLink {
  private pc: PeerConnectionLike | null = null;
  private channel: DataChannelLike | null = null;
  private currentState: QrClientState = 'idle';
  private readonly messageListeners = new Set<(data: unknown) => void>();
  private readonly stateListeners = new Set<(state: QrClientState) => void>();
  private readonly deviceId: string;
  private readonly createPeer: PeerConnectionFactory;
  private readonly gatherTiming: GatherTiming;

  constructor(options: QrClientLinkOptions) {
    this.deviceId = options.deviceId;
    this.createPeer = options.createPeer ?? createLanPeerConnection;
    this.gatherTiming = options.gatherTiming ?? DEFAULT_GATHER_TIMING;
    // Bound, because `usePhoneRoomTransport` and friends pass the methods around.
    this.send = this.send.bind(this);
    this.onMessage = this.onMessage.bind(this);
  }

  get state(): QrClientState {
    return this.currentState;
  }

  /**
   * Answers the host's packed offer; returns the packed answer, or null if the offer is malformed
   * or this device cannot answer. Calling it again drops the earlier attempt.
   */
  async answer(packedOffer: string): Promise<string | null> {
    const offer = unpackHandshake(packedOffer);
    if (!offer) return null;
    this.closePeer();
    const pc = this.createPeer();
    this.pc = pc;
    watchConnectionLost(pc, () => {
      if (this.pc === pc) this.close();
    });
    pc.addEventListener('datachannel', (event) => {
      const channel = channelOf(event);
      if (channel && this.pc === pc) this.adopt(channel);
    });
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp: buildSdp(offer, 'offer') });
      const description = await describeLocal(pc, this.gatherTiming);
      const packed = description && packHandshake(description);
      if (packed && this.pc === pc) {
        this.setState('connecting');
        return packed;
      }
    } catch (err) {
      log.warn('Could not answer the offer:', err);
    }
    if (this.pc === pc) this.close();
    return null;
  }

  /** False if the message was refused (see `sendJson`). */
  send(data: unknown): boolean {
    const result = this.channel ? sendJson(this.channel, data) : 'closed';
    if (result !== 'sent') log.warn(`Message not sent (${result})`);
    return result !== 'refused';
  }

  /** Every JSON message from the host; returns unsubscribe. */
  onMessage(listener: (data: unknown) => void): () => void {
    this.messageListeners.add(listener);
    return () => {
      this.messageListeners.delete(listener);
    };
  }

  onState(listener: (state: QrClientState) => void): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  /** Ends the connection; `answer()` can start a new one. */
  close(): void {
    this.closePeer();
    if (this.currentState !== 'idle') this.setState('closed');
  }

  private adopt(channel: DataChannelLike): void {
    this.channel = channel;
    const opened = () => {
      if (this.channel !== channel || this.currentState === 'open') return;
      sendJson(channel, { type: 'identify', deviceId: this.deviceId } satisfies QrIdentifyMessage);
      this.setState('open');
    };
    channel.addEventListener('open', opened);
    channel.addEventListener('close', () => {
      if (this.channel === channel) this.close();
    });
    const read = createMessageReader();
    channel.addEventListener('message', (event) => {
      const data = read(event);
      if (data === undefined) return;
      for (const listener of [...this.messageListeners]) listener(data);
    });
    if (channel.readyState === 'open') opened();
  }

  private closePeer(): void {
    const { pc, channel } = this;
    this.pc = null;
    this.channel = null;
    try {
      channel?.close();
      pc?.close();
    } catch (err) {
      log.warn('Closing the connection failed:', err);
    }
  }

  private setState(state: QrClientState): void {
    if (this.currentState === state) return;
    this.currentState = state;
    for (const listener of [...this.stateListeners]) listener(state);
  }
}
