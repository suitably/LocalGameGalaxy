import { describe, expect, it } from 'vitest';
import { HAND, PENALTY, START_PEEK, TARGET, powerOf } from './caboRules';

describe('powerOf', () => {
  it('7 and 8 peek at an own card', () => {
    expect(powerOf('S7')).toBe('peekOwn');
    expect(powerOf('H8')).toBe('peekOwn');
  });
  it('9 and 10 peek at another seat', () => {
    expect(powerOf('D9')).toBe('peekOther');
    expect(powerOf('C10')).toBe('peekOther');
  });
  it('J and Q swap blindly', () => {
    expect(powerOf('SJ')).toBe('blindSwap');
    expect(powerOf('HQ')).toBe('blindSwap');
  });
  it('other cards have no power, also deck copies', () => {
    expect(powerOf('SK')).toBeNull();
    expect(powerOf('SA')).toBeNull();
    expect(powerOf('S5')).toBeNull();
    expect(powerOf('S7~2')).toBe('peekOwn');
  });
});

describe('constants', () => {
  it('peeks at two of the four hand slots', () => {
    expect(HAND).toBe(4);
    expect(START_PEEK).toHaveLength(2);
    expect(START_PEEK.every((i) => i < HAND)).toBe(true);
    expect(TARGET).toBe(100);
    expect(PENALTY).toBe(10);
  });
});
