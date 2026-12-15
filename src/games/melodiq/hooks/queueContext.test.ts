import { describe, expect, it } from 'vitest';
import { readOnlyQueueValue, type QueueItem } from './queueContext';

const item: QueueItem = {
  id: 'q1',
  addedAt: 1,
  song: { id: 's1', title: 'Song', artist: 'Artist' } as QueueItem['song'],
};

describe('readOnlyQueueValue (TV queue)', () => {
  it('is empty until the host sends a queue', () => {
    expect(readOnlyQueueValue(null).queue).toEqual([]);
    expect(readOnlyQueueValue(null).nowPlaying).toBeNull();
  });

  it('shows the queue the host sent', () => {
    expect(readOnlyQueueValue([item]).queue).toEqual([item]);
  });

  it('ignores mutations', () => {
    const value = readOnlyQueueValue([item]);
    value.addToQueue(item.song);
    value.removeFromQueue('q1');
    value.clearQueue();
    expect(value.popNext()).toBeNull();
    expect(value.queue).toEqual([item]);
  });
});
