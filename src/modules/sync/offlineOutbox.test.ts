import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEEP_WAITING_MS, MAX_WAITING, OfflineOutbox, type OutboxMessage } from './offlineOutbox';

type Message = OutboxMessage & { n: number };

const message = (n: number, slot: string | null = null, channelId = 'ch') => ({
  n,
  slot,
  channelId,
  resolve: vi.fn(),
});
const numbers = (messages: Message[]) => messages.map(({ n }) => n);
/** The channels named by one `tellMissed`. */
const missedOf = (outbox: OfflineOutbox<Message>) => {
  const channels: string[] = [];
  const stop = outbox.onMissed((channelId) => channels.push(channelId));
  outbox.tellMissed();
  stop();
  return channels;
};

describe('OfflineOutbox', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('keeps only the newest message of a slot, for any time and in publish order', () => {
    const outbox = new OfflineOutbox<Message>();
    const [old, other, newest] = [message(1, 'a'), message(2, 'b'), message(3, 'a')];
    for (const m of [old, other, newest]) outbox.add(m);
    expect(old.resolve).toHaveBeenCalledWith(false);
    vi.advanceTimersByTime(3_600_000);
    expect(newest.resolve).toHaveBeenCalledWith(false);
    expect(numbers(outbox.takeAll())).toEqual([2, 3]);
    expect(missedOf(outbox)).toEqual([]);
    expect(outbox.takeAll()).toEqual([]);
  });

  it('drops other messages after a short time and names their channel once', () => {
    const outbox = new OfflineOutbox<Message>();
    const old = message(1, null, 'x');
    outbox.add(old);
    vi.advanceTimersByTime(KEEP_WAITING_MS - 1);
    outbox.add(message(2, null, 'y'));
    expect(old.resolve).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(old.resolve).toHaveBeenCalledWith(false);
    expect(numbers(outbox.takeAll())).toEqual([2]);
    expect(missedOf(outbox)).toEqual(['x']);
    expect(missedOf(outbox)).toEqual([]);
  });

  it('drops the oldest when too many wait, but no message with a slot', () => {
    const outbox = new OfflineOutbox<Message>();
    outbox.add(message(-1, 'a'));
    for (let n = 0; n < MAX_WAITING + 2; n++) outbox.add(message(n));
    const left = numbers(outbox.takeAll());
    expect(left).toHaveLength(MAX_WAITING + 1);
    expect(left.slice(0, 2)).toEqual([-1, 2]);
    expect(missedOf(outbox)).toEqual(['ch']);
  });

  it('does not send old messages of a phone that slept, whose timers are late', () => {
    const outbox = new OfflineOutbox<Message>();
    const old = message(1);
    outbox.add(old);
    vi.setSystemTime(Date.now() + 3_600_000);
    expect(outbox.takeAll()).toEqual([]);
    expect(old.resolve).toHaveBeenCalledWith(false);
  });

  it('answers everybody when it is cleared', () => {
    const outbox = new OfflineOutbox<Message>();
    const waiting = [message(1), message(2, 'a')];
    waiting.forEach((m) => outbox.add(m));
    outbox.clear();
    for (const { resolve } of waiting) expect(resolve).toHaveBeenCalledWith(false);
    expect(outbox.takeAll()).toEqual([]);
  });
});
