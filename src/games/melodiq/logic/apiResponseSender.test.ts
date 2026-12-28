import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SongMeta } from '../db';
import { handleHostApiRequest } from '../hooks/handleHostApiRequest';
import { ApiChunkBuffer } from './apiChunkBuffer';
import { MAX_WAITING_BYTES, sendApiResponse, type ApiResponseSink } from './apiResponseSender';

const QUEUE_LIMIT = 16 * 1024 * 1024;

/** A data channel to a phone: refuses what does not fit its queue, delivers `perTick` bytes/10 ms. */
function fakeChannel({ perTick = 1024 * 1024, limit = QUEUE_LIMIT } = {}) {
  const queue: string[] = [];
  const buffer = new ApiChunkBuffer();
  const channel = {
    waiting: 0,
    mostWaiting: 0,
    refused: 0,
    delivered: 0,
    open: true,
    limit,
    answers: [] as unknown[],
  };
  const sink: ApiResponseSink = {
    sendToPeer: (_, data) => {
      const line = JSON.stringify(data);
      if (channel.waiting + line.length > channel.limit) {
        channel.refused++;
        return false;
      }
      queue.push(line);
      channel.waiting += line.length;
      channel.mostWaiting = Math.max(channel.mostWaiting, channel.waiting);
      return true;
    },
    bufferedAmount: () => (channel.open ? channel.waiting : null),
  };
  const timer = setInterval(() => {
    for (let sent = 0; queue.length > 0 && sent < perTick;) {
      const line = queue.shift()!;
      sent += line.length;
      channel.waiting -= line.length;
      channel.delivered++;
      const { reqId, index, total, chunk } = JSON.parse(line);
      const result = buffer.add(reqId, index, total, chunk);
      if (result.status === 'complete') channel.answers.push(result.payload);
    }
  }, 10);
  return { channel, sink, stop: () => clearInterval(timer) };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('sendApiResponse (#2270)', () => {
  it('delivers an answer larger than the queue of the connection', async () => {
    const { channel, sink } = fakeChannel();
    const data = 'x'.repeat(QUEUE_LIMIT + 1_000_000);
    const sending = sendApiResponse(sink, 'phone', 'r1', { status: 200, data });
    await vi.advanceTimersByTimeAsync(5000);
    await sending;
    await vi.advanceTimersByTimeAsync(100);
    expect(channel.refused).toBe(0);
    expect(channel.answers).toHaveLength(1);
    expect((channel.answers[0] as { data: string }).data === data).toBe(true);
    // One part may go on top of the limit
    expect(channel.mostWaiting).toBeLessThan(MAX_WAITING_BYTES + 20_000);
  });

  it('brings the list of 2,500 songs with covers to a phone', async () => {
    const { channel, sink } = fakeChannel();
    const coverThumbnail = `data:image/jpeg;base64,${'A'.repeat(5256)}`;
    const songs = Array.from({ length: 2500 }, (_, i) => ({
      id: `local:Artist ${i}/Song.txt`,
      title: `Song ${i}`,
      artist: `Artist ${i}`,
      hasCover: true,
      coverThumbnail,
    })) as SongMeta[];
    const sending = handleHostApiRequest({
      manager: sink,
      peerId: 'phone',
      role: 'guest',
      data: { type: 'api_request', path: '/api/songs', reqId: 'r1' },
      songs,
      getSongById: async () => undefined,
    });
    await vi.advanceTimersByTimeAsync(5000);
    await sending;
    expect(channel.refused).toBe(0);
    expect(channel.answers).toHaveLength(1);
    expect((channel.answers[0] as { data: unknown[] }).data).toHaveLength(2500);
    // Megabytes with the thumbnails in it
    expect(channel.delivered * 16_000).toBeLessThan(1_000_000);
  });

  it('stops when the phone is gone', async () => {
    const { channel, sink, stop } = fakeChannel();
    const sending = sendApiResponse(sink, 'phone', 'r1', {
      status: 200,
      data: 'x'.repeat(2_000_000),
    });
    await vi.advanceTimersByTimeAsync(0);
    channel.open = false;
    stop();
    await vi.advanceTimersByTimeAsync(100);
    await sending;
    expect(channel.waiting).toBeLessThan(MAX_WAITING_BYTES + 20_000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('tells the phone at once when a part was refused', async () => {
    const { channel, sink } = fakeChannel({ limit: 100_000 });
    const sending = sendApiResponse(sink, 'phone', 'r1', {
      status: 200,
      data: 'x'.repeat(1_000_000),
    });
    await vi.advanceTimersByTimeAsync(100);
    await sending;
    expect(channel.refused).toBe(1);
    expect(channel.answers).toEqual([
      { type: 'api_response', reqId: 'r1', status: 500, error: 'Answer not sent completely' },
    ]);
  });
});
