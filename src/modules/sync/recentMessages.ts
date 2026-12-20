/**
 * Remembers the last messages of each channel [ID: MODULES-SYNC-RECENT-MESSAGES]
 *
 * `MqttMailboxService` receives a message once per broker it shares with the sender, and again as
 * a retained message after a reconnect. `seenBefore` tells the copies from the first arrival.
 */
export class RecentMessages {
  private readonly byChannel = new Map<string, Set<string>>();
  private readonly limit: number;

  constructor(limit = 64) {
    this.limit = limit;
  }

  /** True if `raw` was already seen on `channelId`; remembers it otherwise. */
  seenBefore(channelId: string, raw: string): boolean {
    let recent = this.byChannel.get(channelId);
    if (!recent) {
      recent = new Set();
      this.byChannel.set(channelId, recent);
    }
    if (recent.has(raw)) return true;
    recent.add(raw);
    if (recent.size > this.limit) {
      // A Set iterates in insertion order: the first value is the oldest.
      for (const oldest of recent) {
        recent.delete(oldest);
        break;
      }
    }
    return false;
  }

  forget(channelId: string): void {
    this.byChannel.delete(channelId);
  }

  clear(): void {
    this.byChannel.clear();
  }
}
