import { describe, expect, it } from 'vitest';
import { formatDate } from './formatDate';

const ts = Date.UTC(2026, 11, 19, 12, 0, 0);

describe('formatDate', () => {
  it('formats in the given locale', () => {
    expect(formatDate(ts, 'de', { timeZone: 'UTC' })).toBe('19.12.2026');
    expect(formatDate(ts, 'en-US', { timeZone: 'UTC' })).toBe('12/19/2026');
  });

  it('accepts ISO strings and Date objects', () => {
    expect(formatDate('2026-12-19T12:00:00Z', 'de', { timeZone: 'UTC' })).toBe('19.12.2026');
    expect(formatDate(new Date(ts), 'de', { timeZone: 'UTC' })).toBe('19.12.2026');
  });

  it('applies custom options', () => {
    expect(
      formatDate(ts, 'en-US', {
        timeZone: 'UTC',
        month: '2-digit',
        day: '2-digit',
        year: '2-digit',
      }),
    ).toBe('12/19/26');
  });

  it('returns an empty string for invalid input', () => {
    expect(formatDate('nope', 'de')).toBe('');
    expect(formatDate(NaN, 'en')).toBe('');
  });
});
