/**
 * The browser side of WebRTC (`webrtc-polyfill`), for tests that run the real
 * `@thaunknown/simple-peer`:
 * `vi.mock('webrtc-polyfill', async () => (await import('./fakeRtc')).fakeWebrtcPolyfill)`.
 */
class FakeChannel {
  label = 'data';
  readyState = 'open';
  bufferedAmount = 0;
  bufferedAmountLowThreshold = 0;
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (event: { data: unknown }) => void;
  onerror?: (event: { error: Error }) => void;
  send() {}
  close() {
    this.readyState = 'closed';
  }
}

export class FakePeerConnection {
  static last: FakePeerConnection;
  /** The browser refuses new connections, like Chrome beyond its limit. */
  static refuse = false;
  channel = new FakeChannel();
  iceConnectionState = 'new';
  iceGatheringState = 'complete';
  connectionState = 'new';
  signalingState = 'stable';
  localDescription = null;
  closeCalls = 0;
  oniceconnectionstatechange?: () => void;
  constructor() {
    if (FakePeerConnection.refuse) throw new Error('Cannot create so many PeerConnections');
    FakePeerConnection.last = this;
  }
  createDataChannel = () => this.channel;
  createOffer = async () => ({ type: 'offer', sdp: 'v=0' });
  setLocalDescription = async () => {};
  getStats = async () => [{ id: 'pair', type: 'candidate-pair', selected: true }];
  close() {
    this.closeCalls++;
  }
  ice(state: string) {
    this.iceConnectionState = state;
    this.oniceconnectionstatechange?.();
  }
  /** Both sides reached each other: the peer emits `connect`. */
  open() {
    this.ice('connected');
    this.channel.onopen?.();
  }
  /** What Chrome reports when the other side's page is closed. */
  abort() {
    this.channel.onerror?.({ error: new Error('User-Initiated Abort') });
  }
}

export const fakeWebrtcPolyfill = {
  RTCPeerConnection: FakePeerConnection,
  RTCSessionDescription: class {},
  RTCIceCandidate: class {},
};
