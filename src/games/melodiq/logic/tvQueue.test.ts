import { describe, it, expect } from 'vitest';
import { parseTvQueue, toTvQueue, TV_QUEUE_LIMIT } from './tvQueue';

const item = (n: number) => ({
  id: `q${n}`,
  addedAt: n,
  requester: 'Ann',
  participants: [{ id: 'p', name: 'Ann' }],
  song: { id: `s${n}`, title: `Song ${n}`, artist: 'Band', txtContent: '#TITLE:…', cover: 'x' },
});

describe('TV queue', () => {
  it('sends only what the TV renders', () => {
    expect(toTvQueue([item(1)])).toEqual([
      { id: 'q1', addedAt: 1, song: { id: 's1', title: 'Song 1', artist: 'Band' } },
    ]);
  });

  it('caps the entries', () => {
    const queue = Array.from({ length: TV_QUEUE_LIMIT + 5 }, (_, i) => item(i));
    expect(toTvQueue(queue)).toHaveLength(TV_QUEUE_LIMIT);
  });

  it('reads a payload back and drops malformed entries', () => {
    const queue = toTvQueue([item(1), item(2)]);
    expect(parseTvQueue({ queue })).toEqual(queue);
    expect(parseTvQueue({ queue: [queue[0], { id: 'x' }, null] })).toEqual([queue[0]]);
    expect(parseTvQueue({ queue: [] })).toEqual([]);
  });

  it('is null for a malformed payload', () => {
    expect(parseTvQueue(undefined)).toBeNull();
    expect(parseTvQueue({ queue: 'nope' })).toBeNull();
  });
});
