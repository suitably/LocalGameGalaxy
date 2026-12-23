import { describe, expect, it } from 'vitest';
import {
  enqueueNotice,
  noticeDuration,
  NOTICE_ACTION_MS,
  NOTICE_BUSY_MS,
  NOTICE_MS,
  NOTICE_WAITING_LIMIT,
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

  const fill = (count: number, start: readonly Notice[] = []) => {
    let queue = start;
    for (let id = 1; id <= count; id++) queue = enqueueNotice(queue, notice(id));
    return queue;
  };
  const error = (id: number): Notice => ({ id, message: `e${id}`, severity: 'error' });

  it('folds a burst into one counted notice behind the waiting ones', () => {
    const queue = fill(20);
    expect(queue).toHaveLength(NOTICE_WAITING_LIMIT + 2);
    expect(queue.slice(0, -1).map((n) => n.id)).toEqual([1, 2, 3, 4]);
    expect(queue.at(-1)?.folded).toHaveLength(16);
  });

  it('does not count a folded text twice', () => {
    const queue = fill(6);
    expect(enqueueNotice(queue, notice(99, 'm6'))).toBe(queue);
  });

  it('keeps folding while the counted notice waits', () => {
    const queue = enqueueNotice(fill(5).slice(1), notice(6));
    expect(queue.map((n) => n.id)).toEqual([2, 3, 4, 5]);
    expect(queue.at(-1)?.folded).toHaveLength(2);
  });

  it('does not change the counted notice once it is on screen', () => {
    const shown = fill(5).slice(-1);
    const queue = enqueueNotice(shown, notice(6));
    expect(queue[0]).toBe(shown[0]);
    expect(queue.map((n) => n.id)).toEqual([5, 6]);
  });

  it('puts warnings and errors right after the shown notice, in their order, never folded', () => {
    let queue = enqueueNotice(fill(10), error(50));
    queue = enqueueNotice(queue, { ...error(51), severity: 'warning' });
    expect(queue.map((n) => n.id)).toEqual([1, 50, 51, 2, 3, 4, 5]);
  });

  it('gives a warning or error its full time also while others wait', () => {
    expect(noticeDuration([error(1), notice(2)])).toBe(NOTICE_MS);
  });

  it('shortens the shown notice while others wait', () => {
    expect(noticeDuration([notice(1)])).toBe(NOTICE_MS);
    expect(noticeDuration([notice(1), notice(2)])).toBe(NOTICE_BUSY_MS);
  });

  it('leaves a notice with a button longer on screen, also while others wait', () => {
    const withButton = { ...error(1), action: { label: 'Try again', onClick: () => {} } };
    expect(noticeDuration([withButton])).toBe(NOTICE_ACTION_MS);
    expect(noticeDuration([withButton, notice(2)])).toBe(NOTICE_ACTION_MS);
  });
});
