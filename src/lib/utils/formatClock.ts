export interface FormatClockOptions {
  /** Pad minutes to two digits ("05:03" instead of "5:03"). Default false. */
  padMinutes?: boolean;
  /** `auto`: show `h:mm:ss` from one hour; `never`: minutes keep counting ("75:00"). Default `never`. */
  hours?: 'auto' | 'never';
}

/**
 * Formats a duration in seconds as a clock: `m:ss`, `mm:ss` or `h:mm:ss`.
 * Fractions are floored (round or ceil at the call site first); negative and
 * non-finite values show as zero.
 */
export function formatClock(totalSeconds: number, options: FormatClockOptions = {}): string {
  const { padMinutes = false, hours = 'never' } = options;
  const total = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  const ss = String(total % 60).padStart(2, '0');
  if (hours === 'auto' && total >= 3600) {
    const h = Math.floor(total / 3600);
    const mm = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
    return `${h}:${mm}:${ss}`;
  }
  const minutes = String(Math.floor((hours === 'auto' ? total % 3600 : total) / 60));
  return `${padMinutes ? minutes.padStart(2, '0') : minutes}:${ss}`;
}
