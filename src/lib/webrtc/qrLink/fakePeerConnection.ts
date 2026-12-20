/**
 * In-memory `PeerConnectionLike` pair for tests [ID: LIB-WEBRTC-QR-FAKE-PEER]
 *
 * A `FakeNetwork` connects two fake peers once each holds the other's description, like ICE and
 * DTLS would: the offerer's data channel opens and the answerer gets a `datachannel` event.
 */
import { buildSdp, parseSdp } from '../logic/compactSdp';
import type { DataChannelLike, PeerConnectionLike } from './peerConnectionLike';

type Listener = (event: Event) => void;

class Emitter {
  private readonly listeners = new Map<string, Listener[]>();
  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  emit(type: string, fields: Record<string, unknown> = {}): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener({ type, ...fields } as unknown as Event);
    }
  }
}

export class FakeChannel extends Emitter implements DataChannelLike {
  readyState = 'connecting';
  other: FakeChannel | null = null;
  send(data: string): void {
    this.other?.emit('message', { data });
  }
  open(): void {
    this.readyState = 'open';
    this.emit('open');
  }
  close(): void {
    if (this.readyState === 'closed') return;
    this.readyState = 'closed';
    this.emit('close');
    this.other?.close();
  }
}

export class FakePeer extends Emitter implements PeerConnectionLike {
  localDescription: { sdp: string } | null = null;
  iceGatheringState = 'new';
  connectionState = 'new';
  remote: { type: 'offer' | 'answer'; sdp: string } | null = null;
  channel: FakeChannel | null = null;
  closed = false;
  readonly ufrag: string;
  private readonly network: FakeNetwork;

  constructor(network: FakeNetwork, index: number) {
    super();
    this.network = network;
    this.ufrag = `peer${index}`;
  }
  createDataChannel(): FakeChannel {
    this.channel = new FakeChannel();
    return this.channel;
  }
  async setLocalDescription(): Promise<void> {
    if (this.network.failLocalDescription) throw new Error('no WebRTC');
    const description = {
      fingerprint: 'AB'.repeat(32),
      ufrag: this.ufrag,
      pwd: 'p'.repeat(24),
      candidates: [{ address: '192.168.0.7', port: 40000 }],
    };
    this.localDescription = { sdp: buildSdp(description, this.remote ? 'answer' : 'offer') };
    if (this.network.gatheringCompletes) {
      this.iceGatheringState = 'complete';
      this.emit('icegatheringstatechange');
    }
    this.network.tryConnect();
  }
  async setRemoteDescription(description: { type: 'offer' | 'answer'; sdp: string }) {
    this.remote = description;
    this.network.tryConnect();
  }
  close(): void {
    this.closed = true;
    this.channel?.close();
  }
  /** The other device vanished without closing anything (tab closed, Wi-Fi gone). */
  loseConnection(): void {
    this.connectionState = 'failed';
    this.emit('connectionstatechange');
  }
}

export class FakeNetwork {
  readonly peers: FakePeer[] = [];
  /** False: the gathering state never reaches `complete`, as measured without STUN. */
  gatheringCompletes = true;
  failLocalDescription = false;

  createPeer = (): FakePeer => {
    const peer = new FakePeer(this, this.peers.length);
    this.peers.push(peer);
    return peer;
  };

  /** Opens the channel of every offerer / answerer pair that knows each other. */
  tryConnect(): void {
    for (const offerer of this.peers) {
      const channel = offerer.channel;
      if (!channel || channel.other || offerer.closed) continue;
      const answerer = this.peers.find(
        (peer) => peer !== offerer && remoteUfrag(offerer) === peer.ufrag && peer.localDescription,
      );
      if (!answerer || answerer.closed || remoteUfrag(answerer) !== offerer.ufrag) continue;
      const remoteEnd = new FakeChannel();
      channel.other = remoteEnd;
      remoteEnd.other = channel;
      answerer.channel = remoteEnd;
      answerer.emit('datachannel', { channel: remoteEnd });
      remoteEnd.open();
      channel.open();
    }
  }
}

const remoteUfrag = (peer: FakePeer): string | undefined =>
  peer.remote ? parseSdp(peer.remote.sdp)?.ufrag : undefined;
