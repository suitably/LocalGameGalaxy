import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { countdownExpired, isCountdownClock, usePausableCountdown } from './usePausableCountdown';

describe('usePausableCountdown', () => {
  it('expires only after counting down to 0', () => {
    expect(countdownExpired(5, 1)).toBe(false);
    expect(countdownExpired(5, 0)).toBe(true);
  });

  it('treats a start value of 0 as no time limit', () => {
    expect(countdownExpired(0, 0)).toBe(false);
  });

  it('starts running with the full time', () => {
    const Probe = () => {
      const timer = usePausableCountdown(90, () => {});
      return <i data-left={timer.left} data-paused={String(timer.paused)} />;
    };
    const html = renderToString(<Probe />);
    expect(html).toContain('data-left="90"');
    expect(html).toContain('data-paused="false"');
  });

  it('goes on from a saved clock', () => {
    const Probe = () => {
      const timer = usePausableCountdown(90, () => {}, { from: { left: 12, paused: true } });
      return <i data-left={timer.left} data-paused={String(timer.paused)} />;
    };
    const html = renderToString(<Probe />);
    expect(html).toContain('data-left="12"');
    expect(html).toContain('data-paused="true"');
  });

  it('knows a saved clock', () => {
    expect(isCountdownClock({ left: 12, paused: false })).toBe(true);
    for (const v of [null, 12, { left: 12 }, { left: null, paused: false }])
      expect(isCountdownClock(v)).toBe(false);
  });
});
