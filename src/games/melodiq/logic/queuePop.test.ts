import { describe, expect, it } from 'vitest';
import { withoutQueueEntry } from './queuePop';

const entry = (id: string) => ({ id });

describe('withoutQueueEntry', () => {
  it('removes only the taken entry', () => {
    expect(withoutQueueEntry([entry('a'), entry('b')], 'a')).toEqual([entry('b')]);
  });

  it('keeps a song that was queued after the next entry was read (#921)', () => {
    const readQueue = [entry('next'), entry('later')];
    const latestQueue = [...readQueue, entry('skipped')];

    expect(withoutQueueEntry(latestQueue, readQueue[0].id)).toEqual([
      entry('later'),
      entry('skipped'),
    ]);
  });

  it('leaves the queue unchanged when the entry is gone already', () => {
    expect(withoutQueueEntry([entry('b')], 'a')).toEqual([entry('b')]);
  });
});
