import { describe, it, expect, beforeEach } from 'vitest';
import { storage } from './storage';

const isCount = (v: unknown): v is { n: number } =>
  typeof v === 'object' && v !== null && typeof (v as { n?: unknown }).n === 'number';

describe('storage.getValidated', () => {
  beforeEach(() => storage.clear());

  it('returns the fallback for a missing key', () => {
    expect(storage.getValidated('vk', isCount, null)).toBeNull();
  });

  it('returns the fallback for malformed JSON', () => {
    storage.set('vk', '{oops');
    expect(storage.getValidated('vk', isCount, { n: 0 })).toEqual({ n: 0 });
  });

  it('returns the fallback for a wrong shape', () => {
    storage.set('vk', JSON.stringify({ n: 'x' }));
    expect(storage.getValidated('vk', isCount, null)).toBeNull();
    storage.set('vk', 'null');
    expect(storage.getValidated('vk', isCount, null)).toBeNull();
  });

  it('returns the stored value for the right shape', () => {
    storage.setJson('vk', { n: 3 });
    expect(storage.getValidated('vk', isCount, null)).toEqual({ n: 3 });
  });
});
