/**
 * Guest side of the room listener [ID: LIB-WEBRTC-DIRECT-CLIENT-LINK] (ADR-0014 path A)
 *
 * Connects to the host device's listener with the join data from the invite link, sends the
 * hello and is open once the host page admitted it. A lost connection is retried with a growing
 * pause until `close()`, rarely once it is clear the host is out of reach; the join data stays valid for the life of the listener's certificate.
 *
 * The object has the shape `createClientPeerTransport` needs (`PeerClientLike` in
 * `src/modules/room-game/peerTransport.ts`). Protocol: docs/tasks/ROOM-LISTENER.md.
 */
import { buildListenerAnswer, type DirectJoin } from '../logic/directJoin';
import { createLogger } from '../../logger';
import {
  createLanPeerConnection,
  createMessageReader,
  sendJson,
  watchConnectionLost,
  type DataChannelLike,
  type PeerConnectionFactory,
  type PeerConnectionLike,
} from '../qrLink/peerConnectionLike';

const log = createLogger('DirectClientLink');

/** `waiting`: the connection failed or was lost, the next attempt is scheduled. */
export type DirectClientState = 'idle' | 'connecting' | 'open' | 'waiting' | 'closed';

const DIRECT_RETRY_MS = [1000, 2000, 4000, 8000];
const DIRECT_CONNECT_TIMEOUT_MS = 10000;
/** Failed attempts after which a link that was never open counts as unreachable. */
export const DIRECT_UNREACHABLE_FAILURES = 3;
/** Pause once unreachable: not given up, the guest may walk into the host's Wi-Fi later. */
const DIRECT_UNREACHABLE_RETRY_MS = 60000;
/**
 * Without a welcome by then the hello is sent once more: a listener from before the fix of #1255 loses
 * about every third one. While the guest waits, a listener ignores a second hello, and so does the
 * host page afterwards.
 */
const HELLO_REPEAT_MS = 1000;
/** The listener closes a guest whose hello is longer (docs/tasks/ROOM-LISTENER.md §3). */
const MAX_HELLO_BYTES = 2000;

export interface DirectClientLinkOptions {
  join: DirectJoin;
  /** First frame, as JSON: what the host page needs to admit this guest. */
  hello: unknown;
  createPeer?: PeerConnectionFactory;
  /** Pauses before attempt 2, 3, …; the last one repeats. */
  retryMs?: number[];
  connectTimeoutMs?: number;
}

const isWelcome = (event: Event): boolean => {
  if (!('data' in event) || typeof event.data !== 'string') return false;
  try {
    const data: unknown = JSON.parse(event.data);
    return typeof data === 'object' && data !== null && 't' in data && data.t === 'welcome';
  } catch {
    return false;
  }
};

export class DirectClientLink {
  private pc: PeerConnectionLike | null = null;
  private channel: DataChannelLike | null = null;
  private currentState: DirectClientState = 'idle';
  private failedAttempts = 0;
  private wasOpen = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private helloTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly messageListeners = new Set<(data: unknown) => void>();
  private readonly stateListeners = new Set<(state: DirectClientState) => void>();
  private readonly join: DirectJoin;
  private readonly helloText: string;
  private readonly createPeer: PeerConnectionFactory;
  private readonly retryMs: number[];
  private readonly connectTimeoutMs: number;

  constructor(options: DirectClientLinkOptions) {
    this.join = options.join;
    this.helloText = JSON.stringify(options.hello);
    this.createPeer = options.createPeer ?? createLanPeerConnection;
    this.retryMs = options.retryMs?.length ? options.retryMs : DIRECT_RETRY_MS;
    this.connectTimeoutMs = options.connectTimeoutMs ?? DIRECT_CONNECT_TIMEOUT_MS;
    // Bound, because the room transport passes the methods around.
    this.send = this.send.bind(this);
    this.onMessage = this.onMessage.bind(this);
  }

  get state(): DirectClientState {
    return this.currentState;
  }

  /** Attempts since the link was last open; lets a screen say "the host does not answer". */
  get failures(): number {
    return this.failedAttempts;
  }

  /** True once the host page admitted this link at least once. */
  get everOpen(): boolean {
    return this.wasOpen;
  }

  /** Starts connecting. No effect while the link is running or after `close()`. */
  start(): void {
    if (this.currentState !== 'idle') return;
    if (new TextEncoder().encode(this.helloText).length > MAX_HELLO_BYTES) {
      log.warn('Hello too long for the listener');
      this.setState('closed');
      return;
    }
    void this.connect();
  }

  /** False if the message was refused (see `sendJson`). */
  send(data: unknown): boolean {
    const channel = this.currentState === 'open' ? this.channel : null;
    const result = channel ? sendJson(channel, data) : 'closed';
    if (result !== 'sent') log.warn(`Message not sent (${result})`);
    return result !== 'refused';
  }

  /** Every JSON message from the host page; returns unsubscribe. */
  onMessage(listener: (data: unknown) => void): () => void {
    this.messageListeners.add(listener);
    return () => {
      this.messageListeners.delete(listener);
    };
  }

  onState(listener: (state: DirectClientState) => void): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  /** Ends the link for good. */
  close(): void {
    this.closePeer();
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.setState('closed');
  }

  private async connect(): Promise<void> {
    this.setState('connecting');
    let pc: PeerConnectionLike;
    try {
      pc = this.createPeer();
    } catch (err) {
      log.warn('No peer connection could be created:', err);
      this.lost();
      return;
    }
    this.pc = pc;
    const lost = () => {
      if (this.pc === pc) this.lost();
    };
    watchConnectionLost(pc, lost);
    this.connectTimer = setTimeout(lost, this.connectTimeoutMs);
    try {
      this.adopt(pc.createDataChannel('room'), lost);
      // The offer stays as the browser made it; only the answer is built here.
      await pc.setLocalDescription();
      const answer = pc.localDescription && buildListenerAnswer(this.join, pc.localDescription.sdp);
      if (!answer) {
        log.warn('No answer could be built from the join data');
        if (this.pc === pc) this.close();
        return;
      }
      if (this.pc === pc) await pc.setRemoteDescription({ type: 'answer', sdp: answer });
    } catch (err) {
      log.warn('Connecting to the listener failed:', err);
      lost();
    }
  }

  private adopt(channel: DataChannelLike, lost: () => void): void {
    this.channel = channel;
    let welcomed = false;
    const read = createMessageReader();
    channel.addEventListener('open', () => {
      if (this.channel !== channel) return;
      channel.send(this.helloText);
      this.helloTimer = setTimeout(() => {
        if (channel.readyState === 'open') channel.send(this.helloText);
      }, HELLO_REPEAT_MS);
    });
    channel.addEventListener('close', lost);
    channel.addEventListener('message', (event) => {
      if (this.channel !== channel) return;
      if (!welcomed) {
        // The first frame is always the listener's welcome: the host page admitted us.
        if (!isWelcome(event)) return;
        welcomed = true;
        this.failedAttempts = 0;
        this.wasOpen = true;
        this.clearConnectTimers();
        this.setState('open');
        return;
      }
      const data = read(event);
      if (data === undefined) return;
      for (const listener of [...this.messageListeners]) listener(data);
    });
  }

  private lost(): void {
    this.closePeer();
    if (this.currentState === 'closed') return;
    const shortPause = this.retryMs[Math.min(this.failedAttempts, this.retryMs.length - 1)];
    this.failedAttempts += 1;
    const unreachable = !this.wasOpen && this.failedAttempts >= DIRECT_UNREACHABLE_FAILURES;
    const pause = unreachable ? DIRECT_UNREACHABLE_RETRY_MS : shortPause;
    this.setState('waiting');
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.currentState === 'waiting') void this.connect();
    }, pause);
  }

  private clearConnectTimers(): void {
    for (const timer of [this.connectTimer, this.helloTimer]) if (timer) clearTimeout(timer);
    this.connectTimer = null;
    this.helloTimer = null;
  }

  private closePeer(): void {
    const { pc, channel } = this;
    this.pc = null;
    this.channel = null;
    this.clearConnectTimers();
    try {
      channel?.close();
      pc?.close();
    } catch (err) {
      log.warn('Closing the connection failed:', err);
    }
  }

  private setState(state: DirectClientState): void {
    if (this.currentState === state) return;
    this.currentState = state;
    for (const listener of [...this.stateListeners]) listener(state);
  }
}
