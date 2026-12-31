/**
 * Host side of the room listener [ID: LIB-WEBRTC-LISTENER-HOST-LINK] (ADR-0014 path A)
 *
 * The host page's connection to the listener on the same device (a WebSocket on loopback). It
 * admits or rejects every guest by its hello and then is the hub of the star: the object has the
 * shape `createHostPeerTransport` needs (`PeerHostLike` in
 * `src/modules/room-game/peerTransport.ts`). Guests stay connected to the listener while this
 * page reloads; the roster arrives again on connect. Protocol: docs/tasks/ROOM-LISTENER.md §3.
 */
import { createLogger } from '../../logger';
import { localId } from '../../secureRandom';
import { createFrameReader, toFrames } from '../qrLink/chunking';
import { isRecord } from '../../utils/isRecord';

const log = createLogger('ListenerHostLink');

/** The part of `WebSocket` the link uses; a real `WebSocket` satisfies it. */
export interface SocketLike {
  /** Bytes not yet handed to the listener. */
  readonly bufferedAmount?: number;
  send(data: string): void;
  close(): void;
  addEventListener(type: string, listener: (event: Event) => void): void;
}

export type ListenerHostState = 'idle' | 'connecting' | 'open' | 'waiting' | 'closed';

const LISTENER_RETRY_MS = [500, 1000, 2000, 5000];
/** After this many failures in a row the listener may have a new address: a restart changes it. */
const ASK_URL_AFTER_FAILURES = 3;

export interface ListenerHostLinkOptions {
  /** `controlUrl` of `GET /api/room-listener`; holds the host token. */
  controlUrl: string;
  /** Decides about a guest: its device id to admit it, null to reject it. May be async. */
  admit: (hello: unknown) => string | null | Promise<string | null>;
  createSocket?: (url: string) => SocketLike;
  /** Asks where the listener is now; null keeps the known `controlUrl`. */
  findControlUrl?: () => Promise<string | null>;
  retryMs?: number[];
}

type MessageListener = (peerId: string, data: unknown) => void;
type PeerListener = (peerId: string, connected: boolean) => void;

type ListenerFrame =
  | { t: 'roster'; ids: string[] }
  | { t: 'hello'; peer: number; data: string }
  | { t: 'msg'; from: string; data: string }
  | { t: 'left'; id: string };

function parseFrame(text: string): ListenerFrame | null {
  let frame: unknown;
  try {
    frame = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(frame)) return null;
  const { t, ids, peer, data, from, id } = frame;
  if (t === 'roster' && Array.isArray(ids)) {
    return { t, ids: ids.filter((entry): entry is string => typeof entry === 'string') };
  }
  if (t === 'hello' && typeof peer === 'number' && typeof data === 'string') {
    return { t, peer, data };
  }
  if (t === 'msg' && typeof from === 'string' && typeof data === 'string') return { t, from, data };
  if (t === 'left' && typeof id === 'string') return { t, id };
  return null;
}

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

export class ListenerHostLink {
  private socket: SocketLike | null = null;
  private currentState: ListenerHostState = 'idle';
  private failedAttempts = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  /** Admitted guests and the reader that joins the frames of their large messages. */
  private readonly peers = new Map<string, { read: (received: string) => string | null }>();
  private readonly messageListeners = new Set<MessageListener>();
  private readonly peerListeners = new Set<PeerListener>();
  private readonly stateListeners = new Set<(state: ListenerHostState) => void>();
  private readonly backListeners = new Set<() => void>();
  /** The connection was lost or failed: what was sent since then reached no guest. */
  private wasAway = false;
  private controlUrl: string;
  private readonly findControlUrl: ListenerHostLinkOptions['findControlUrl'];
  private isAskingUrl = false;
  private readonly admit: ListenerHostLinkOptions['admit'];
  private readonly createSocket: (url: string) => SocketLike;
  private readonly retryMs: number[];

  constructor(options: ListenerHostLinkOptions) {
    this.controlUrl = options.controlUrl;
    this.findControlUrl = options.findControlUrl;
    this.admit = options.admit;
    this.createSocket = options.createSocket ?? ((url) => new WebSocket(url));
    this.retryMs = options.retryMs?.length ? options.retryMs : LISTENER_RETRY_MS;
  }

  get state(): ListenerHostState {
    return this.currentState;
  }

  /** Connects to the listener and keeps reconnecting until `dispose()`. */
  start(): void {
    if (this.currentState === 'idle') this.connect();
  }

  on(event: 'message', listener: MessageListener): () => void;
  on(event: 'peer', listener: PeerListener): () => void;
  on(event: 'message' | 'peer', listener: MessageListener | PeerListener): () => void {
    const set: Set<MessageListener | PeerListener> =
      event === 'message' ? this.messageListeners : this.peerListeners;
    set.add(listener);
    return () => {
      set.delete(listener);
    };
  }

  /** Called when a guest was admitted, and for every guest still there after a reconnect. */
  onPeerConnected(listener: (peerId: string) => void): () => void {
    return this.on('peer', (peerId, connected) => {
      if (connected) listener(peerId);
    });
  }

  /** Called when a guest is gone (`PeerHostLike.onPeerDisconnected`). */
  onPeerDisconnected(listener: (peerId: string) => void): () => void {
    return this.on('peer', (peerId, connected) => {
      if (!connected) listener(peerId);
    });
  }

  /**
   * Called once per outage, when the listener has the page again and told which guests are still
   * there (`PeerHostLike.onBack`). They noticed nothing: their own links stayed open (#2162).
   */
  onBack(listener: () => void): () => void {
    this.backListeners.add(listener);
    return () => {
      this.backListeners.delete(listener);
    };
  }

  onState(listener: (state: ListenerHostState) => void): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  /** False if the message was refused as too large. */
  sendToPeer(peerId: string, data: unknown): boolean {
    return !this.peers.has(peerId) || this.sendFrames(data, [peerId]);
  }

  /**
   * Bytes still waiting for the listener (`PeerHostLike.bufferedAmount`), the same for every guest:
   * all share one socket. What the listener itself still has to send to a guest is not known here.
   */
  bufferedAmount(peerId: string): number | null {
    return this.peers.has(peerId) ? (this.socket?.bufferedAmount ?? 0) : null;
  }

  broadcast(data: unknown): boolean {
    return this.peers.size === 0 || this.sendFrames(data, undefined);
  }

  getConnectedPeers(): { peerId: string; deviceId?: string }[] {
    return [...this.peers.keys()].map((peerId) => ({ peerId, deviceId: peerId }));
  }

  dispose(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    const { socket } = this;
    this.socket = null;
    socket?.close();
    this.setState('closed');
    this.peers.clear();
    this.messageListeners.clear();
    this.peerListeners.clear();
    this.stateListeners.clear();
    this.backListeners.clear();
  }

  private connect(): void {
    this.setState('connecting');
    let socket: SocketLike;
    try {
      socket = this.createSocket(this.controlUrl);
    } catch (err) {
      log.warn('Could not open the listener socket:', err);
      this.retryLater();
      return;
    }
    this.socket = socket;
    socket.addEventListener('open', () => {
      if (this.socket !== socket) return;
      this.failedAttempts = 0;
      this.setState('open');
    });
    socket.addEventListener('message', (event) => {
      if (this.socket !== socket || !('data' in event) || typeof event.data !== 'string') return;
      const frame = parseFrame(event.data);
      if (frame) this.handle(frame);
    });
    const ended = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.retryLater();
    };
    socket.addEventListener('close', ended);
    socket.addEventListener('error', ended);
  }

  private retryLater(): void {
    if (this.currentState === 'closed') return;
    const pause = this.retryMs[Math.min(this.failedAttempts, this.retryMs.length - 1)];
    this.failedAttempts += 1;
    this.wasAway = true;
    this.setState('waiting');
    if (this.failedAttempts >= ASK_URL_AFTER_FAILURES) void this.askControlUrl();
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.currentState === 'waiting') this.connect();
    }, pause);
  }

  /** The next attempt uses the answer; retrying goes on meanwhile. */
  private async askControlUrl(): Promise<void> {
    if (!this.findControlUrl || this.isAskingUrl) return;
    this.isAskingUrl = true;
    try {
      this.controlUrl = (await this.findControlUrl()) ?? this.controlUrl;
    } catch (err) {
      log.warn('Could not ask for the listener again:', err);
    } finally {
      this.isAskingUrl = false;
    }
  }

  private handle(frame: ListenerFrame): void {
    switch (frame.t) {
      case 'roster': {
        // After a reconnect: guests that left meanwhile go, the others count as connected again.
        const present = new Set(frame.ids);
        for (const peerId of [...this.peers.keys()]) {
          if (!present.has(peerId)) this.removePeer(peerId);
        }
        for (const peerId of frame.ids) this.addPeer(peerId);
        // The listener also repeats the roster on an open connection, which is no outage.
        if (!this.wasAway) return;
        this.wasAway = false;
        for (const listener of [...this.backListeners]) listener();
        return;
      }
      case 'hello':
        void this.decide(frame.peer, frame.data);
        return;
      case 'msg': {
        const peer = this.peers.get(frame.from);
        if (!peer) return;
        const text = peer.read(frame.data);
        const data = text === null ? undefined : parseJson(text);
        if (data === undefined) return;
        for (const listener of [...this.messageListeners]) listener(frame.from, data);
        return;
      }
      case 'left':
        this.removePeer(frame.id);
    }
  }

  private async decide(peer: number, hello: string): Promise<void> {
    const { socket } = this;
    let peerId: string | null = null;
    try {
      peerId = await this.admit(parseJson(hello));
    } catch (err) {
      log.warn('Admission check failed:', err);
    }
    // The answer belongs to the socket the hello came from; after a reconnect it comes again.
    if (this.socket !== socket) return;
    if (!peerId) {
      this.sendControl({ t: 'drop', peer });
      return;
    }
    this.sendControl({ t: 'admit', peer, id: peerId });
    // A reload reuses the id: start with a fresh reader and announce the guest again.
    this.peers.delete(peerId);
    this.addPeer(peerId);
  }

  private addPeer(peerId: string): void {
    if (!this.peers.has(peerId)) this.peers.set(peerId, { read: createFrameReader() });
    for (const listener of [...this.peerListeners]) listener(peerId, true);
  }

  private removePeer(peerId: string): void {
    if (!this.peers.delete(peerId)) return;
    for (const listener of [...this.peerListeners]) listener(peerId, false);
  }

  private sendFrames(data: unknown, to: string[] | undefined): boolean {
    const frames = toFrames(JSON.stringify(data), localId());
    if (!frames) {
      log.warn('Message not sent (too large)');
      return false;
    }
    for (const frame of frames) this.sendControl({ t: 'send', to, data: frame });
    return true;
  }

  private sendControl(frame: Record<string, unknown>): void {
    if (this.currentState !== 'open' || !this.socket) return;
    try {
      this.socket.send(JSON.stringify(frame));
    } catch (err) {
      log.warn('Listener socket send failed:', err);
    }
  }

  private setState(state: ListenerHostState): void {
    if (this.currentState === state) return;
    this.currentState = state;
    for (const listener of [...this.stateListeners]) listener(state);
  }
}
