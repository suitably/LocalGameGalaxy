import { describe, expect, it } from 'vitest';
import { initialOf } from './initials';

describe('initialOf', () => {
  it('upper-cases the first letter', () => {
    expect(initialOf('anna')).toBe('A');
    expect(initialOf('Bob')).toBe('B');
  });

  it('skips leading whitespace', () => {
    expect(initialOf('  zoe')).toBe('Z');
  });

  it('keeps emoji surrogate pairs whole', () => {
    expect(initialOf('🎲 Dice')).toBe('🎲');
  });

  it('uses the fallback for empty, blank or missing names', () => {
    expect(initialOf('')).toBe('?');
    expect(initialOf('   ')).toBe('?');
    expect(initialOf(undefined)).toBe('?');
    expect(initialOf(null, '')).toBe('');
  });
});
