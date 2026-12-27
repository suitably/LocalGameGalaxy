import { describe, expect, it } from 'vitest';
import { CHUNK_CHARS, MAX_CHUNKS, createFrameReader, toFrames } from './chunking';

const readAll = (frames: string[]) => {
  const read = createFrameReader();
  return frames.map((frame) => read(frame));
};

describe('toFrames / createFrameReader', () => {
  it('sends a small message unchanged', () => {
    expect(toFrames('{"a":1}', 'm1')).toEqual(['{"a":1}']);
    expect(readAll(['{"a":1}'])).toEqual(['{"a":1}']);
  });

  it('splits a large message and puts it together again', () => {
    const text = JSON.stringify({ drawing: 'x'.repeat(CHUNK_CHARS * 2 + 5) });
    const frames = toFrames(text, 'm1')!;
    expect(frames).toHaveLength(3);
    expect(frames.every((frame) => frame.length <= CHUNK_CHARS + 20)).toBe(true);
    expect(readAll(frames)).toEqual([null, null, text]);
  });

  it('keeps characters outside the basic plane intact', () => {
    const text = `"${'😀'.repeat(CHUNK_CHARS)}"`;
    const frames = toFrames(text, 'm1')!;
    expect(readAll(frames).at(-1)).toBe(text);
  });

  it('does not cut an emoji in two at a frame boundary (#1777)', () => {
    const text = `${'x'.repeat(CHUNK_CHARS - 1)}😀${'y'.repeat(CHUNK_CHARS)}`;
    const frames = toFrames(text, 'm1')!;
    // Both connections send well-formed text: half an emoji arrives as U+FFFD.
    const received = frames.map((frame) =>
      new TextDecoder().decode(new TextEncoder().encode(frame)),
    );
    expect(readAll(received).at(-1)).toBe(text);
    expect(frames.map((frame) => frame.split(':')[2])).toEqual(frames.map(() => '3'));
  });

  it('frames a short text that starts with the frame marker', () => {
    const frames = toFrames('#not-json', 'm1')!;
    expect(frames).toEqual(['#m1:0:1:#not-json']);
    expect(readAll(frames)).toEqual(['#not-json']);
  });

  it('refuses a message that is too large', () => {
    expect(toFrames('x'.repeat(CHUNK_CHARS * MAX_CHUNKS + 1), 'm1')).toBeNull();
    expect(toFrames('x'.repeat(CHUNK_CHARS * MAX_CHUNKS), 'm1')).toHaveLength(MAX_CHUNKS);
  });

  it('handles several messages in a row with one reader', () => {
    const big = 'y'.repeat(CHUNK_CHARS + 1);
    const read = createFrameReader();
    const out = [...toFrames(big, 'a')!, '{"small":true}', ...toFrames(big, 'b')!].map(read);
    expect(out).toEqual([null, big, '{"small":true}', null, big]);
  });

  it('drops a broken sequence and recovers with the next message', () => {
    const big = 'z'.repeat(CHUNK_CHARS * 2 + 1);
    const [f0, f1, f2] = toFrames(big, 'a')!;
    const read = createFrameReader();
    expect([f0, f2].map(read)).toEqual([null, null]); // a frame is missing
    expect(read(f1)).toBeNull(); // no message in progress
    expect([f0, toFrames(big, 'b')![1]].map(read)).toEqual([null, null]); // other message's frame
    expect([f0, f1, f2].map(read)).toEqual([null, null, big]);
    expect(['#a:5:2:x', '#a:0:0:x', `#a:0:${MAX_CHUNKS + 1}:x`, '#garbage'].map(read)).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });
});
