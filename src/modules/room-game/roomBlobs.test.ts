import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BLOB_PART_CHARS,
  BLOB_REQUEST_DELAY_MS,
  BLOB_RETRY_MS,
  RoomBlobs,
  blobRef,
  isBlobRef,
} from './roomBlobs';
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
  const join = (playerId: string, isHost = false) => {
    const store = new RoomBlobs({ transport, channel: 'c', playerId, isHost });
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
    vi.advanceTimersByTime(BLOB_RETRY_MS);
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
});
