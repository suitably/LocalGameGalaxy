/**
 * What `MqttMailboxService` keeps while no broker is connected [ID: MODULES-SYNC-OUTBOX] (#1304)
 *
 * After an outage the others need the current state and nothing that is outdated:
 * - a message with a `slot` replaces the earlier one of that slot and stays until a broker is back
 *   (room states: only the newest counts);
 * - any other message (hello, ping, move) waits `KEEP_WAITING_MS`, enough for the first
 *   connection, and at most `MAX_WAITING` of them wait. Then it is dropped, and `tellMissed`
 *   names its channel once.
 *
 * Either way `resolve` is called within `KEEP_WAITING_MS`; `false` for a kept message only means
 * that it is not out yet.
 */

/** Longer than a broker takes to answer, shorter than a move stays of interest. */
export const KEEP_WAITING_MS = 10_000;
/** The first messages of a room are a handful; more than this is a running game. */
export const MAX_WAITING = 50;

export interface OutboxMessage {
  channelId: string;
  /** Only the newest message of a slot counts; `null`: every message counts, for a short time. */
  slot: string | null;
  resolve: (sent: boolean) => void;
}

interface Entry<M> {
  message: M;
  at: number;
  timer: ReturnType<typeof setTimeout>;
}

export class OfflineOutbox<M extends OutboxMessage> {
  /** In publish order: a replaced slot moves to the end. The key of a slotless message is unique. */
  private readonly entries = new Map<string | symbol, Entry<M>>();
  /** Channels of which messages were dropped since `tellMissed`. */
  private readonly missed = new Set<string>();
  private readonly missedListeners = new Set<(channelId: string) => void>();

  add(message: M): void {
    const key = message.slot ?? Symbol('message');
    this.forget(message.slot);
    const timer = setTimeout(() => this.expire(key), KEEP_WAITING_MS);
    this.entries.set(key, { message, at: Date.now(), timer });
    if (message.slot !== null) return;
    const waiting = [...this.entries.keys()].filter((k) => typeof k === 'symbol');
    if (waiting.length > MAX_WAITING) this.expire(waiting[0]);
  }

  /** A newer message of this slot is on its way. */
  forget(slot: string | null): void {
    if (slot !== null) this.remove(slot)?.resolve(false);
  }

  /** Everything that still counts, in publish order; the outbox is empty afterwards. */
  takeAll(): M[] {
    const now = Date.now();
    // The timers of a phone that slept are late.
    for (const [key, { at }] of [...this.entries]) {
      if (typeof key === 'symbol' && now - at >= KEEP_WAITING_MS) this.expire(key);
    }
    return [...this.entries.keys()].flatMap((key) => this.remove(key) ?? []);
  }

  onMissed(listener: (channelId: string) => void): () => void {
    this.missedListeners.add(listener);
    return () => {
      this.missedListeners.delete(listener);
    };
  }

  /** Tells the listeners which channels had messages dropped, each once. */
  tellMissed(): void {
    const channels = [...this.missed];
    this.missed.clear();
    for (const channelId of channels) {
      for (const listener of [...this.missedListeners]) listener(channelId);
    }
  }

  /** Forgets everything, the listeners too. */
  clear(): void {
    for (const key of [...this.entries.keys()]) this.remove(key)?.resolve(false);
    this.missed.clear();
    this.missedListeners.clear();
  }

  private remove(key: string | symbol): M | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    clearTimeout(entry.timer);
    this.entries.delete(key);
    return entry.message;
  }

  /** The time of a message is over: one with a slot stays, but its sender waits no longer. */
  private expire(key: string | symbol): void {
    const message = this.entries.get(key)?.message;
    if (!message) return;
    message.resolve(false);
    if (message.slot !== null) return;
    this.remove(key);
    this.missed.add(message.channelId);
  }
}
