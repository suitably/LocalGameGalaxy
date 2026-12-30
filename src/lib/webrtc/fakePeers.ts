/** In-memory stand-ins for `@thaunknown/simple-peer` and `bittorrent-tracker`, for tests of the WebRTC layer. */
type Listener = (...args: unknown[]) => void;

class FakeEmitter {
  private listeners = new Map<string, Set<Listener>>();
  on(event: string, listener: Listener) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(listener);
    return this;
  }
  once(event: string, listener: Listener) {
    const wrapper: Listener = (...args) => {
      this.off(event, wrapper);
      listener(...args);
    };
    return this.on(event, wrapper);
  }
  off(event: string, listener: Listener) {
    this.listeners.get(event)?.delete(listener);
    return this;
  }
  emit(event: string, ...args: unknown[]) {
    [...(this.listeners.get(event) ?? [])].forEach((l) => l(...args));
  }
}

export class FakePeer extends FakeEmitter {
  static created: FakePeer[] = [];
  connected = false;
  destroyed = false;
  bufferSize = 0;
  sent: string[] = [];
  signalled: unknown[] = [];
  opts?: unknown;
  constructor(opts?: unknown) {
    super();
    this.opts = opts;
    FakePeer.created.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  signal(data: unknown) {
    this.signalled.push(data);
  }
  destroy() {
    this.destroyed = true;
    this.connected = false;
  }
  open() {
    this.connected = true;
    this.emit('connect');
  }
  receive(message: object) {
    this.emit('data', JSON.stringify(message) + '\n');
  }
  sentMessages() {
    return this.sent.map((s) => JSON.parse(s.trim()));
  }
}

export class FakeTracker extends FakeEmitter {
  static last: FakeTracker | null = null;
  started = false;
  stopped = false;
  destroyed = false;
  opts: { announce: string[]; rtcConfig?: RTCConfiguration };
  constructor(opts: { announce: string[]; rtcConfig?: RTCConfiguration }) {
    super();
    this.opts = opts;
    FakeTracker.last = this;
  }
  start() {
    this.started = true;
  }
  stop() {
    this.stopped = true;
  }
  destroy() {
    this.destroyed = true;
  }
}

/** A phone's tracker channel: connected, with the host's side of it being `trackerPeer`. */
export function openTrackerChannel(id = 'tp-1') {
  const trackerPeer = new FakePeer() as FakePeer & { id: string };
  trackerPeer.id = id;
  trackerPeer.connected = true;
  FakeTracker.last!.emit('peer', trackerPeer);
  return trackerPeer;
}

/** An offer of a phone with the certificate `certificate` (64 hex digits), if it names one. */
export const offer = (connectionId: string, certificate?: string) => ({
  connectionId,
  signal: {
    type: 'offer',
    sdp: certificate
      ? `v=0\r\na=fingerprint:sha-256 ${certificate.toUpperCase().match(/../g)!.join(':')}\r\n`
      : 'sdp',
  },
});

/** Negotiates a data peer over the channel and returns it, connected. */
export function connectPhone(trackerPeer: FakePeer, connectionId = 'c1', certificate?: string) {
  const before = FakePeer.created.length;
  trackerPeer.receive(offer(connectionId, certificate));
  const dataPeer = FakePeer.created[before];
  dataPeer.open();
  return dataPeer;
}
