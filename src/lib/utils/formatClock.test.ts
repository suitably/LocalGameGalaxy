import { describe, expect, it } from 'vitest';
import { formatClock } from './formatClock';

describe('formatClock', () => {
  it.each([
    [0, '0:00'],
    [5, '0:05'],
    [59, '0:59'],
    [60, '1:00'],
    [65, '1:05'],
    [600, '10:00'],
    [3599, '59:59'],
    [3600, '60:00'],
    [3725, '62:05'],
  ])('default: %d -> %s', (input, expected) => {
    expect(formatClock(input)).toBe(expected);
  });

  it.each([
    [0, '00:00'],
    [5, '00:05'],
    [65, '01:05'],
    [600, '10:00'],
    [3725, '62:05'],
  ])('padMinutes: %d -> %s', (input, expected) => {
    expect(formatClock(input, { padMinutes: true })).toBe(expected);
  });

  it.each([
    [0, '0:00'],
    [59, '0:59'],
    [3599, '59:59'],
    [3600, '1:00:00'],
    [3725, '1:02:05'],
    [36000, '10:00:00'],
  ])('hours auto: %d -> %s', (input, expected) => {
    expect(formatClock(input, { hours: 'auto' })).toBe(expected);
  });

  it('combines padMinutes with hours auto below one hour', () => {
    expect(formatClock(65, { padMinutes: true, hours: 'auto' })).toBe('01:05');
    expect(formatClock(3725, { padMinutes: true, hours: 'auto' })).toBe('1:02:05');
  });

  it('floors fractions', () => {
    expect(formatClock(65.9)).toBe('1:05');
  });

  it('shows negative and non-finite values as zero', () => {
    expect(formatClock(-5)).toBe('0:00');
    expect(formatClock(Number.NaN)).toBe('0:00');
    expect(formatClock(Number.POSITIVE_INFINITY)).toBe('0:00');
    expect(formatClock(-5, { padMinutes: true })).toBe('00:00');
  });
});
