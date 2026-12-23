import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CODE_ALPHABET,
  localId,
  randomBytes,
  randomHex,
  randomInt,
  randomString,
} from './secureRandom';

describe('secureRandom', () => {
  const originalCrypto = globalThis.crypto;

  afterEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal('crypto', originalCrypto);
  });

  it('never calls Math.random', () => {
    const mathRandom = vi.spyOn(Math, 'random');
    randomBytes(8);
    randomHex(8);
    randomString(6, CODE_ALPHABET);
    randomInt(90);
    expect(mathRandom).not.toHaveBeenCalled();
  });

  it('returns hex of twice the byte length', () => {
    expect(randomHex(16)).toMatch(/^[0-9a-f]{32}$/);
  });

  it('returns strings of the requested length from the alphabet', () => {
    for (let i = 0; i < 50; i++) expect(randomString(6, CODE_ALPHABET)).toMatch(/^[0-9A-Z]{6}$/);
    expect(randomString(0, CODE_ALPHABET)).toBe('');
  });

  it('returns every whole number below the limit, and nothing else', () => {
    const seen = new Set(Array.from({ length: 500 }, () => randomInt(5)));
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4]);
    expect(randomInt(1)).toBe(0);
    for (const limit of [0, -1, 1.5, 2 ** 32 + 1, NaN])
      expect(() => randomInt(limit)).toThrow(RangeError);
  });

  it('draws a number again that would favour the first ones', () => {
    // 2^32 - 1 is the one value above the largest multiple of 3.
    const draws = [
      [255, 255, 255, 255],
      [0, 0, 1, 1],
    ];
    vi.stubGlobal('crypto', {
      getRandomValues: (arr: Uint8Array) => (arr.set(draws.shift()!), arr),
    });
    expect(randomInt(3)).toBe(257 % 3);
  });

  it('skips bytes that would favour the first characters', () => {
    // Alphabet of 3: 255 is outside the largest multiple of 3 (255) and must be skipped.
    const bytes = [255, 0, 255, 1, 2, 255, 255, 255, 255, 255, 255];
    vi.stubGlobal('crypto', {
      getRandomValues: (arr: Uint8Array) => {
        arr.forEach((_, i) => (arr[i] = bytes[i % bytes.length]));
        return arr;
      },
    });
    expect(randomString(3, 'abc')).toBe('abc');
  });

  it('rejects unusable alphabets', () => {
    expect(() => randomString(4, 'a')).toThrow(RangeError);
  });

  it('throws instead of falling back when Web Crypto is missing', () => {
    vi.stubGlobal('crypto', undefined);
    expect(() => randomBytes(4)).toThrow('crypto.getRandomValues is not available');
  });
});

describe('localId', () => {
  it('returns prefix, underscore and a base36 body of the given length', () => {
    expect(localId('tok', 5)).toMatch(/^tok_[0-9a-z]{5}$/);
  });

  it('defaults to 8 characters and omits the separator without a prefix', () => {
    expect(localId()).toMatch(/^[0-9a-z]{8}$/);
  });

  it('does not repeat across many calls', () => {
    const ids = new Set(Array.from({ length: 500 }, () => localId('x')));
    expect(ids.size).toBe(500);
  });
});
