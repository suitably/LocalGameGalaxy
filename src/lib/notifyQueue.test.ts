import { describe, expect, it } from 'vitest';
import {
  closeNotice,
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

  it('shows the same text again when the first one is already leaving (#2209)', () => {
    const leaving = closeNotice([notice(1, 'a')], 1);
    const queue = enqueueNotice(leaving, notice(2, 'a'));
    expect(queue.map((n) => n.id)).toEqual([1, 2]);
    expect(enqueueNotice(queue, notice(3, 'a'))).toBe(queue);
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

  describe('a notice that stays until it is closed', () => {
    const staying: Notice = { id: 90, message: 's', severity: 'warning', untilClosed: true };
    const ids = (queue: readonly Notice[]) => queue.map((n) => n.id);

    it('has no duration and waits behind all others', () => {
      expect(noticeDuration([staying])).toBeNull();
      expect(ids(enqueueNotice(fill(2), staying))).toEqual([1, 2, 90]);
    });

    it('makes way for another notice and comes back, announced only once', () => {
      const queue = enqueueNotice([staying], notice(1));
      expect(ids(queue)).toEqual([1, 90]);
      expect(queue[1].seen).toBe(true);
      expect(ids(enqueueNotice(queue, notice(2)))).toEqual([1, 2, 90]);
      expect(ids(enqueueNotice(queue, error(3)))).toEqual([1, 3, 90]);
      expect(enqueueNotice(queue, { ...staying, id: 91 })).toBe(queue);
    });

    it('is not marked as announced before it was on screen', () => {
      const queue = enqueueNotice(enqueueNotice([notice(1)], staying), notice(2));
      expect(ids(queue)).toEqual([1, 2, 90]);
      expect(queue[2].seen).toBeUndefined();
    });

    it('does not shorten the notice before it', () => {
      expect(noticeDuration([notice(1), staying])).toBe(NOTICE_MS);
      expect(noticeDuration([notice(1), notice(2), staying])).toBe(NOTICE_BUSY_MS);
    });

    it('does not come back once it is closed', () => {
      const leaving = closeNotice([staying], 90);
      expect(leaving[0].closing).toBe(true);
      expect(ids(enqueueNotice(leaving, notice(1)))).toEqual([90, 1]);
      expect(ids(closeNotice([notice(1), staying], 90))).toEqual([1]);
    });
  });
});
