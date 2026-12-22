import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BLOB_MAX_REQUESTS,
  BLOB_MAX_UNNAMED,
  BLOB_PART_CHARS,
  BLOB_REPLY_DELAY_MS,
  BLOB_REPLY_SPREAD_MS,
  BLOB_REQUEST_DELAY_MS,
  BLOB_RETRY_MS,
  RoomBlobs,
  blobRef,
  isBlobRef,
} from './roomBlobs';
import { BLOB_MAX_UNFINISHED } from './blobAssembly';
import { BLOB_ANSWERS_PER_WINDOW, BLOB_ANSWER_COOLDOWN_MS } from './blobAnswerLimit';
import { createMemoryTransport } from './roomTransport';

const big = 'drawing😀'.repeat(BLOB_PART_CHARS / 4);

function room() {
  const memory = createMemoryTransport();
  const sent: { kind: string; from: string }[] = [];
  const transport = {
    subscribe: memory.subscribe,
    publish(channel: string, msg: unknown) {
      sent.push(msg as { kind: string; from: string });
      memory.publish(channel, msg);
    },
  };
  const join = (playerId: string, isHost = false, random?: () => number) => {
    const store = new RoomBlobs({ transport, channel: 'c', playerId, isHost, random });
    store.start();
    return store;
  };
  return { sent, join, transport };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('RoomBlobs', () => {
  it('sends large content once, in parts, to everyone in the room', () => {
    const { sent, join } = room();
    const host = join('h', true);
    const guest = join('a');
    const ref = guest.put(big);
    expect(isBlobRef(ref)).toBe(true);
    expect(host.get(ref)).toBe(big);
    expect(sent.length).toBe(Math.ceil(big.length / BLOB_PART_CHARS));
    expect(sent.length).toBeGreaterThan(1);
  });

  it('gives a late joiner everything it asks for, answered by the host only', () => {
    const { sent, join } = room();
    const host = join('h', true);
    const guest = join('a');
    const refs = [host.put('one'), guest.put('two')];
    const late = join('late');
    sent.length = 0;
    late.need(refs);
    // One grace period, then one request after the other without waiting again.
    vi.advanceTimersByTime(BLOB_REQUEST_DELAY_MS + 10);
    expect(refs.map((ref) => late.get(ref))).toEqual(['one', 'two']);
    expect(sent.filter((m) => m.kind === 'part').map((m) => m.from)).toEqual(['h', 'h']);
  });

  it('gets content the host lacks from another device on the repeat', () => {
    const { join } = room();
    const guest = join('a');
    const ref = guest.put('kept by a guest');
    const host = join('h', true);
    host.need([ref]);
    vi.advanceTimersByTime(BLOB_REQUEST_DELAY_MS);
    expect(host.get(ref)).toBeUndefined();
    vi.advanceTimersByTime(BLOB_RETRY_MS + BLOB_REPLY_DELAY_MS + BLOB_REPLY_SPREAD_MS);
    expect(host.get(ref)).toBe('kept by a guest');
  });

  it('does not let a missing item block the others, and tells listeners', () => {
    const { join } = room();
    const host = join('h', true);
    const ref = host.put('there');
    const late = join('late');
    const listener = vi.fn();
    late.onChange(listener);
    late.need([blobRef('nobody has this'), ref]);
    vi.advanceTimersByTime(BLOB_REQUEST_DELAY_MS + BLOB_RETRY_MS);
    expect(late.get(ref)).toBe('there');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(late.version()).toBe(1);
  });

  it('refuses content that does not match its reference, and stops asking when stopped', () => {
    const { sent, join, transport } = room();
    const late = join('late');
    const ref = blobRef('real');
    transport.publish('c', { kind: 'part', from: 'x', id: ref, index: 0, total: 1, data: 'fake' });
    expect(late.get(ref)).toBeUndefined();
    late.need([ref]);
    late.stop();
    sent.length = 0;
    vi.advanceTimersByTime(BLOB_RETRY_MS * 10);
    expect(sent).toEqual([]);
  });

  it('answers a repeated request with one copy only', () => {
    const { sent, join } = room();
    const author = join('a', false, () => 0);
    const other = join('b', false, () => 0.5);
    const third = join('c', false, () => 1);
    const ref = author.put('shared');
    expect([other.get(ref), third.get(ref)]).toEqual(['shared', 'shared']);
    const late = join('late');
    sent.length = 0;
    late.need([ref]);
    vi.advanceTimersByTime(60_000);
    expect(late.get(ref)).toBe('shared');
    expect(sent.filter((m) => m.kind === 'part').map((m) => m.from)).toEqual(['a']);
  });

  it('releases what the state no longer names, but not what it has not named yet', () => {
    const { join } = room();
    const host = join('h', true);
    const old = host.put('first game');
    host.need([old]);
    const early = host.put('not yet in the state');
    host.need([]);
    expect(host.get(old)).toBeUndefined();
    expect(host.get(early)).toBe('not yet in the state');
  });

  it('stops asking for lost content, also once a new game names nothing', () => {
    const { sent, join } = room();
    const late = join('late');
    const lost = blobRef('gone');
    late.need([lost]);
    vi.advanceTimersByTime(30 * 60_000);
    expect(sent).toHaveLength(BLOB_MAX_REQUESTS);
    late.need([lost]);
    vi.advanceTimersByTime(60_000);
    expect(sent).toHaveLength(BLOB_MAX_REQUESTS);

    const gone = blobRef('gone too');
    late.need([gone]);
    vi.advanceTimersByTime(BLOB_REQUEST_DELAY_MS);
    sent.length = 0;
    late.need([]);
    vi.advanceTimersByTime(60_000);
    expect(sent).toEqual([]);
  });

  it('bounds the unfinished items, dropping the oldest', () => {
    const { join, transport } = room();
    const late = join('late');
    const content = (n: number) => `${n}`.padEnd(8, '-');
    const part = (n: number, index: number) =>
      transport.publish('c', {
        kind: 'part',
        from: 'x',
        id: blobRef(content(n)),
        index,
        total: 2,
        data: content(n).slice(index * 4, index * 4 + 4),
      });
    for (let n = 0; n <= BLOB_MAX_UNFINISHED; n++) part(n, 0);
    part(1, 1);
    part(0, 1);
    expect(late.get(blobRef(content(1)))).toBe(content(1));
    expect(late.get(blobRef(content(0)))).toBeUndefined();
  });

  it('answers as host once the party names this device, also with no page open', () => {
    const { join } = room();
    const promoted = join('a');
    const ref = promoted.put('kept');
    promoted.setRoomRole({ hostId: 'a', standbyId: null });
    const late = join('late');
    late.need([ref]);
    vi.advanceTimersByTime(BLOB_REQUEST_DELAY_MS + 10);
    expect(late.get(ref)).toBe('kept');
  });

  const whole = (content: string) => ({
    kind: 'part',
    from: 'x',
    id: blobRef(content),
    index: 0,
    total: 1,
    data: content,
  });

  it('keeps only so much that no state names, but all it put or was asked to need', () => {
    const { join, transport } = room();
    const device = join('a');
    const own = device.put('own drawing');
    device.need([blobRef('named')]);
    transport.publish('c', whole('named'));
    for (let n = 0; n <= BLOB_MAX_UNNAMED; n++) transport.publish('c', whole(`flood ${n}`));
    expect(device.get(blobRef('flood 0'))).toBeUndefined();
    expect(device.get(blobRef(`flood ${BLOB_MAX_UNNAMED}`))).toBeDefined();
    expect([device.get(own), device.get(blobRef('named'))]).toEqual(['own drawing', 'named']);
  });

  it('ignores a part whose numbers are not whole', () => {
    const { join, transport } = room();
    const late = join('late');
    for (const bad of [{ total: 1.5 }, { index: 0.5 }]) {
      expect(() => transport.publish('c', { ...whole('x'), ...bad })).not.toThrow();
    }
    expect(late.get(blobRef('x'))).toBeUndefined();
  });

  it('does not answer a requester without end', () => {
    const { sent, join, transport } = room();
    const host = join('h', true);
    const ref = host.put('asked a lot');
    const want = (from: string) =>
      transport.publish('c', { kind: 'want', from, id: ref, retry: 0 });
    const parts = () => sent.filter((m) => m.kind === 'part').length;
    sent.length = 0;
    for (let i = 0; i < 50; i++) want('greedy');
    expect(parts()).toBe(1);
    want('other');
    expect(parts()).toBe(2);
    vi.advanceTimersByTime(BLOB_ANSWER_COOLDOWN_MS);
    want('greedy');
    expect(parts()).toBe(3);

    const many = Array.from({ length: BLOB_ANSWERS_PER_WINDOW + 5 }, (_, i) => host.put(`${i}`));
    sent.length = 0;
    for (const id of many) transport.publish('c', { kind: 'want', from: 'all', id, retry: 0 });
    expect(parts()).toBe(BLOB_ANSWERS_PER_WINDOW);
  });

  it('says what it gave up, and asks again on a retry or a new host', () => {
    const { join } = room();
    const late = join('late');
    const ref = blobRef('comes back');
    late.setRoomRole({ hostId: 'h', standbyId: null });
    late.need([ref]);
    const changes = vi.fn();
    late.onChange(changes);
    vi.advanceTimersByTime(30 * 60_000);
    expect(late.isLost(ref)).toBe(true);
    expect(changes).toHaveBeenCalled();

    const holder = join('h', true);
    holder.need([ref]);
    holder.put('comes back');
    expect(late.get(ref)).toBe('comes back');
    expect(late.isLost(ref)).toBe(false);

    const gone = blobRef('gone');
    late.need([gone]);
    vi.advanceTimersByTime(30 * 60_000);
    late.retryLost();
    expect(late.isLost(gone)).toBe(false);
    vi.advanceTimersByTime(30 * 60_000);
    late.setRoomRole({ hostId: 'b', standbyId: null });
    expect(late.isLost(gone)).toBe(false);
  });
});
