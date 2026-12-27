import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_PREFIXES } from '../../lib/storage';
import { LATE_MS, MAX_SENDERS, MessageNumbers } from './messageNumbers';

const TOPIC = 'lgg/room/';
const KEY = `${STORAGE_PREFIXES.MESSAGE_NUMBERS}${TOPIC}ch`;
const DAY = 24 * 60 * 60 * 1000;

describe('MessageNumbers', () => {
  let numbers: MessageNumbers;
  const takes = (...of: number[]) => of.map((n) => numbers.isNew('ch', 's', n));
  const reload = () => (numbers = new MessageNumbers(TOPIC));

  beforeEach(() => {
    vi.useFakeTimers();
    storage.clear();
    reload();
  });
  afterEach(() => vi.useRealTimers());

  it('counts the own messages per channel', () => {
    expect([numbers.next('a', 'me'), numbers.next('a', 'me'), numbers.next('b', 'me')]).toEqual([
      1, 2, 1,
    ]);
    expect(numbers.isNew('a', 'me', 2)).toBe(false);
  });

  it('takes each number once, per channel and sender', () => {
    expect(takes(1, 2, 1, 2, 3)).toEqual([true, true, false, false, true]);
    expect(numbers.isNew('ch', 'other', 1)).toBe(true);
    expect(numbers.isNew('other', 's', 1)).toBe(true);
  });

  it('takes a number late once, but not after its time', () => {
    expect(takes(5, 4, 4)).toEqual([true, true, false]);
    vi.advanceTimersByTime(LATE_MS);
    expect(takes(3)).toEqual([true]);
    vi.advanceTimersByTime(1);
    expect(takes(2)).toEqual([false]);
  });

  it('waits for the last missing numbers only', () => {
    expect(takes(1000, 743, 744, 999)).toEqual([true, false, true, true]);
    // 254 of the earlier ones are still missing; the newer ones take their place.
    expect(takes(1200, 745, 1199)).toEqual([true, false, true]);
  });

  it('refuses what is no number', () => {
    for (const bad of [0, -1, 1.5, NaN, Infinity, '7', null, {}]) {
      expect(numbers.isNew('ch', 's', bad)).toBe(false);
    }
    expect(takes(1)).toEqual([true]);
  });

  it('knows after a reload what was taken, and takes nothing late', () => {
    takes(1, 3);
    reload();
    expect(takes(1, 2, 3, 4)).toEqual([false, false, false, true]);
  });

  it('forgets the sender not heard for longest', () => {
    takes(1);
    for (let i = 1; i < MAX_SENDERS; i++) numbers.isNew('ch', `s${i}`, 1);
    takes(2);
    numbers.isNew('ch', 'one more', 1);
    expect(numbers.isNew('ch', 's2', 1)).toBe(false);
    expect(takes(2)).toEqual([false]);
    expect(numbers.isNew('ch', 's1', 1)).toBe(true);
  });

  it('gives up a channel nobody used for 90 days', () => {
    takes(1);
    vi.setSystemTime(Date.now() + 90 * DAY);
    reload();
    numbers.open('other');
    expect(storage.get(KEY)).not.toBe('');
    vi.setSystemTime(Date.now() + 1);
    reload();
    numbers.open('other');
    expect(storage.get(KEY)).toBe('');
  });

  it.each([
    'no json',
    '[]',
    '{"at":1}',
    '{"at":"x","senders":[]}',
    '{"at":1,"senders":[null,["s"]]}',
  ])('starts afresh from a broken entry: %s', (broken) => {
    storage.set(KEY, broken);
    expect(takes(1, 1)).toEqual([true, false]);
  });
});
