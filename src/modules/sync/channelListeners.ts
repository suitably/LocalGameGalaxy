/**
 * Who takes the messages of a mailbox's channels [ID: MODULES-SYNC-CHANNEL-LISTENERS]
 *
 * Screens listen to one channel or, like a list of games, to all channels they listed. A stand-in
 * takes the messages of a channel only while no screen does (#2313).
 */
import type { MessageListener } from './MqttMailboxService';

export class ChannelListeners<T> {
  readonly global = new Set<MessageListener<T>>();
  /** The channels the global listeners asked for. */
  listed: ReadonlySet<string> = new Set();
  private readonly own = new Map<string, Set<MessageListener<T>>>();
  private readonly standIns = new Map<string, MessageListener<T>>();

  add(channelId: string, listener: MessageListener<T>): void {
    this.own.set(channelId, (this.own.get(channelId) ?? new Set()).add(listener));
  }

  remove(channelId: string, listener: MessageListener<T>): void {
    const own = this.own.get(channelId);
    own?.delete(listener);
    if (own?.size === 0) this.own.delete(channelId);
  }

  /** One per channel; the newest counts. */
  setStandIn(channelId: string, listener: MessageListener<T>): void {
    this.standIns.set(channelId, listener);
  }

  removeStandIn(channelId: string, listener: MessageListener<T>): void {
    if (this.standIns.get(channelId) === listener) this.standIns.delete(channelId);
  }

  /** Whether a screen takes the messages of the channel. */
  isHeard(channelId: string): boolean {
    return this.own.has(channelId) || (this.global.size > 0 && this.listed.has(channelId));
  }

  hasOnlyStandIn(channelId: string): boolean {
    return this.standIns.has(channelId) && !this.isHeard(channelId);
  }

  /** Whether anybody takes them. */
  isNeeded(channelId: string): boolean {
    return this.standIns.has(channelId) || this.isHeard(channelId);
  }

  /** Those who get a message now; who leaves while an earlier one handles it gets it no more. */
  *takers(channelId: string): Generator<[kind: string, listener: MessageListener<T>]> {
    const standIn = this.standIns.get(channelId);
    if (standIn && !this.isHeard(channelId)) {
      yield ['Stand-in', standIn];
      return;
    }
    for (const listener of this.own.get(channelId) ?? []) yield ['Channel', listener];
    for (const listener of this.global) yield ['Global', listener];
  }

  clear(): void {
    this.global.clear();
    this.listed = new Set();
    this.own.clear();
    this.standIns.clear();
  }
}
