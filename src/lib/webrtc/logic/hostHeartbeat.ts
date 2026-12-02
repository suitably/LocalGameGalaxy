import {
  HEARTBEAT_CHECK_MS,
  isPeerStale,
  isPingDue,
  pingMessage,
  smoothRtt,
  type PingMessage,
} from '../heartbeat';

/** What the heartbeat needs from the host that owns the peers. */
export interface HostHeartbeatHooks {
  /** Ids of the peers currently held. */
  peerIds: () => string[];
  /** Drops a peer that stayed silent for too long. */
  dropPeer: (peerId: string) => void;
  /** Sends the ping to every connected phone. */
  broadcastPing: (ping: PingMessage) => void;
}

/**
 * The host side of the data-channel heartbeat: remembers when each phone was last heard from
 * and its smoothed round trip, pings every `PING_INTERVAL_MS` and drops phones silent for
 * `PEER_TIMEOUT_MS`. The check timer starts with the first tracked peer and runs until `stop`.
 */
export class HostHeartbeat {
  private lastSeenAt = new Map<string, number>();
  private rttMs = new Map<string, number>();
  private lastPingAt: number | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  private readonly hooks: HostHeartbeatHooks;

  constructor(hooks: HostHeartbeatHooks) {
    this.hooks = hooks;
  }

  /** Starts watching a peer (and the check timer, if it is not running yet). */
  track(peerId: string): void {
    this.lastSeenAt.set(peerId, Date.now());
    this.start();
  }

  /** Records that anything was received from the peer. */
  heardFrom(peerId: string): void {
    this.lastSeenAt.set(peerId, Date.now());
  }

  /** Folds a pong (`t` is the host's send time of the ping) into the peer's round trip. */
  recordPong(peerId: string, t: number): void {
    const rtt = smoothRtt(this.rttMs.get(peerId) ?? null, Date.now() - t);
    if (rtt !== null) this.rttMs.set(peerId, rtt);
  }

  /** Smoothed round trip to a peer in ms, or null before its first pong. */
  getRttMs(peerId: string): number | null {
    return this.rttMs.get(peerId) ?? null;
  }

  forget(peerId: string): void {
    this.lastSeenAt.delete(peerId);
    this.rttMs.delete(peerId);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.lastPingAt = null;
    this.lastSeenAt.clear();
    this.rttMs.clear();
  }

  private start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      const now = Date.now();
      for (const peerId of this.hooks.peerIds()) {
        if (isPeerStale(this.lastSeenAt.get(peerId) ?? now, now)) this.hooks.dropPeer(peerId);
      }
      if (isPingDue(this.lastPingAt, now)) {
        this.lastPingAt = now;
        this.hooks.broadcastPing(pingMessage(now));
      }
    }, HEARTBEAT_CHECK_MS);
  }
}
