import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveResumeTime, waitForCanPlay } from './audioResume';

describe('resolveResumeTime', () => {
  it('carries a playing position forward by the elapsed time', () => {
    expect(resolveResumeTime(10, 1000, 1100, true, null)).toBeCloseTo(10.1);
  });

  it('caps the extrapolation at 0.3 s', () => {
    expect(resolveResumeTime(10, 1000, 6000, true, null)).toBeCloseTo(10.3);
  });

  it('does not extrapolate while paused', () => {
    expect(resolveResumeTime(10, 1000, 6000, false, null)).toBe(10);
  });

  it('prefers the live last position over the pending snapshot', () => {
    expect(resolveResumeTime(10, 1000, 1000, false, 4)).toBe(10);
  });

  it('falls back to the pending snapshot without a last position', () => {
    expect(resolveResumeTime(0, 0, 5000, true, 4)).toBe(4);
  });

  it('returns null without last position and snapshot', () => {
    expect(resolveResumeTime(0, 0, 5000, true, null)).toBeNull();
    expect(resolveResumeTime(0, 0, 5000, true, undefined)).toBeNull();
  });
});

type Listener = () => void;

function fakeMedia(readyState: number) {
  const listeners = new Map<string, Set<Listener>>();
  const el = {
    readyState,
    addEventListener: vi.fn((type: string, fn: Listener) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)?.add(fn);
    }),
    removeEventListener: vi.fn((type: string, fn: Listener) => {
      listeners.get(type)?.delete(fn);
    }),
  };
  const fire = (type: string) => [...(listeners.get(type) ?? [])].forEach((fn) => fn());
  return { el: el as unknown as HTMLMediaElement, raw: el, fire, listeners };
}

describe('waitForCanPlay', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('resolves at once when already ready', async () => {
    const m = fakeMedia(2);
    await waitForCanPlay(m.el, 800);
    expect(m.raw.addEventListener).not.toHaveBeenCalled();
  });

  it('resolves on canplay and removes the listener', async () => {
    const m = fakeMedia(0);
    let done = false;
    void waitForCanPlay(m.el, 800).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(100);
    expect(done).toBe(false);
    m.fire('canplay');
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(true);
    expect(m.listeners.get('canplay')?.size).toBe(0);
  });

  it('resolves after the timeout without an event', async () => {
    const m = fakeMedia(1);
    let done = false;
    void waitForCanPlay(m.el, 800).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(799);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
  });
});
