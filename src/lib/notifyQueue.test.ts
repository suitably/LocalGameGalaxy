import { describe, expect, it } from 'vitest';
import {
  enqueueNotice,
  noticeDuration,
  NOTICE_BUSY_MS,
  NOTICE_LIMIT,
  NOTICE_MS,
  type Notice,
} from './notifyQueue';

const notice = (id: number, message = `m${id}`): Notice => ({ id, message, severity: 'info' });

describe('notify queue', () => {
  it('appends in order', () => {
    expect(enqueueNotice([notice(1)], notice(2)).map((n) => n.id)).toEqual([1, 2]);
  });

  it('does not add the same text and severity twice', () => {
    const queue = [notice(1, 'a')];
    expect(enqueueNotice(queue, notice(2, 'a'))).toBe(queue);
    expect(enqueueNotice(queue, { ...notice(3, 'a'), severity: 'error' })).toHaveLength(2);
  });

  it('keeps the shown notice and drops the oldest waiting one when full', () => {
    let queue: readonly Notice[] = [];
    for (let id = 1; id <= NOTICE_LIMIT + 1; id++) queue = enqueueNotice(queue, notice(id));
    expect(queue.map((n) => n.id)).toEqual([1, 3, 4, 5]);
  });

  it('shortens the shown notice while others wait', () => {
    expect(noticeDuration([notice(1)])).toBe(NOTICE_MS);
    expect(noticeDuration([notice(1), notice(2)])).toBe(NOTICE_BUSY_MS);
  });
});
