import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { countdownState, useCountdownTo } from './useCountdownTo';
import { useNow } from './useNow';

describe('countdownState', () => {
  it('rounds seconds up', () => {
    expect(countdownState(10_000, 9_001)).toEqual({ msLeft: 999, secondsLeft: 1, done: false });
    expect(countdownState(10_000, 0)).toEqual({ msLeft: 10_000, secondsLeft: 10, done: false });
  });

  it('is done at and after the deadline', () => {
    expect(countdownState(10_000, 10_000)).toEqual({ msLeft: 0, secondsLeft: 0, done: true });
    expect(countdownState(10_000, 12_000).msLeft).toBe(0);
  });

  it('is idle without a deadline', () => {
    expect(countdownState(null, 5)).toEqual({ msLeft: 0, secondsLeft: 0, done: false });
    expect(countdownState(undefined, 5).done).toBe(false);
  });
});

describe('time hooks', () => {
  afterEach(() => vi.useRealTimers());

  it('useNow reads the current time on first render', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1234);
    const Probe = () => <i data-now={useNow(500)} />;
    expect(renderToString(<Probe />)).toContain('data-now="1234"');
  });

  it('useCountdownTo derives seconds from the clock', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    const Probe = () => {
      const c = useCountdownTo(4_500);
      return <i data-s={c.secondsLeft} data-done={String(c.done)} />;
    };
    expect(renderToString(<Probe />)).toContain('data-s="4"');
    vi.setSystemTime(5_000);
    expect(renderToString(<Probe />)).toContain('data-done="true"');
  });
});
