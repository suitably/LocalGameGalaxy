/**
 * Which messages of a channel were already carried out [ID: MODULES-SYNC-MESSAGE-NUMBERS] (#2194)
 *
 * Encryption proves that a message was made with the room key, not that it is new: whoever
 * subscribes at a public broker can record a move and send the same bytes again. So a sender numbers
 * its messages per channel, and a receiver takes each number once. The highest number per sender is
 * kept in local storage, because a host that reloads its page has to know it too. No clock of another
 * device is compared: phones with a wrong time have to be able to play.
 *
 * A number below the highest that has not arrived is taken for `LATE_MS`: with two brokers a message
 * can overtake the one before it. After a reload none is.
 */
import { storage, STORAGE_PREFIXES } from '../../lib/storage';

/** Longer than a broker connection that went dead takes to be noticed and to deliver the rest. */
export const LATE_MS = 120_000;
/** A device that joins hears of a sender whose earlier numbers it never got; only the last wait. */
const MAX_LATE = 256;
/** Every page load is a new sender; the ones not heard for longest are forgotten. */
export const MAX_SENDERS = 100;
/** A saved room (Stammtisch) keeps its key for good; a room nobody opened for so long is given up. */
const FORGET_MS = 90 * 24 * 60 * 60 * 1000;

interface Sender {
  highest: number;
  /** Numbers below `highest` that have not arrived, with the time at which that was noticed. */
  late: Map<number, number>;
}

interface StoredNumbers {
  at: number;
  /** Highest number per sender, the one heard last at the end. */
  senders: [string, number][];
}

const isNumber = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) > 0;

function read(key: string): StoredNumbers | null {
  const value = storage.getJson<Partial<StoredNumbers> | null>(key, null);
  if (typeof value?.at !== 'number' || !Array.isArray(value.senders)) return null;
  const senders = value.senders.filter(
    (entry) => Array.isArray(entry) && typeof entry[0] === 'string' && isNumber(entry[1]),
  );
  return { at: value.at, senders };
}

function removeForgotten(): void {
  for (const key of storage.findKeysWithPrefix(STORAGE_PREFIXES.MESSAGE_NUMBERS)) {
    if (Date.now() - (read(key)?.at ?? 0) > FORGET_MS) storage.remove(key);
  }
}

export class MessageNumbers {
  private readonly topicPrefix: string;
  /** Senders per channel; a `Map` keeps the one heard last at the end. */
  private readonly channels = new Map<string, Map<string, Sender>>();
  private readonly own = new Map<string, number>();

  constructor(topicPrefix: string) {
    this.topicPrefix = topicPrefix;
  }

  /** The number of the next message this device sends as `senderId`. */
  next(channelId: string, senderId: string): number {
    const number = (this.own.get(channelId) ?? 0) + 1;
    this.own.set(channelId, number);
    // Noted too: after a reload this device has another id and would take its old messages.
    this.isNew(channelId, senderId, number);
    return number;
  }

  /** Reads what is stored for a channel; before its first message can arrive. */
  open(channelId: string): Map<string, Sender> {
    const known = this.channels.get(channelId);
    if (known) return known;
    if (this.channels.size === 0) removeForgotten();
    const stored = read(this.key(channelId))?.senders ?? [];
    const senders = new Map(
      stored.map(([id, highest]): [string, Sender] => [id, { highest, late: new Map() }]),
    );
    this.channels.set(channelId, senders);
    return senders;
  }

  /** True the first time a message arrives; notes it. */
  isNew(channelId: string, senderId: string, number: unknown): boolean {
    if (!isNumber(number)) return false;
    const senders = this.open(channelId);
    const sender = senders.get(senderId) ?? { highest: 0, late: new Map<number, number>() };
    const now = Date.now();

    if (number <= sender.highest) {
      const missedAt = sender.late.get(number);
      sender.late.delete(number);
      return missedAt !== undefined && now - missedAt <= LATE_MS;
    }

    for (const [missed, at] of sender.late) if (now - at > LATE_MS) sender.late.delete(missed);
    for (let n = Math.max(sender.highest + 1, number - MAX_LATE); n < number; n++) {
      sender.late.set(n, now);
    }
    for (const oldest of sender.late.keys()) {
      if (sender.late.size <= MAX_LATE) break;
      sender.late.delete(oldest);
    }
    sender.highest = number;

    senders.delete(senderId);
    senders.set(senderId, sender);
    for (const longestSilent of senders.keys()) {
      if (senders.size <= MAX_SENDERS) break;
      senders.delete(longestSilent);
    }
    this.store(channelId, senders, now);
    return true;
  }

  private key(channelId: string): string {
    return `${STORAGE_PREFIXES.MESSAGE_NUMBERS}${this.topicPrefix}${channelId}`;
  }

  private store(channelId: string, senders: Map<string, Sender>, at: number): void {
    const stored: StoredNumbers = {
      at,
      senders: [...senders].map(([id, { highest }]) => [id, highest]),
    };
    storage.set(this.key(channelId), JSON.stringify(stored));
  }
}
