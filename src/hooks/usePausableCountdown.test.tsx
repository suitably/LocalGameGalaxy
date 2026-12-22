import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { countdownExpired, usePausableCountdown } from './usePausableCountdown';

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
});
