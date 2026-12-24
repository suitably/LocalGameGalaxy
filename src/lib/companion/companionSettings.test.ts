import { afterEach, describe, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '../storageCore';
import {
  getHelperBaseUrl,
  getHelperUrl,
  hasStoredServer,
  setHelperToken,
  setHelperUrl,
} from './companionSettings';

describe('companion URL', () => {
  afterEach(() => {
    storage.remove(STORAGE_KEYS.HELPER_URL);
  });

  it('defaults to the local companion server', () => {
    expect(getHelperUrl()).toBe('http://localhost:3000');
    expect(getHelperBaseUrl()).toBe('http://localhost:3000');
  });

  it('drops a trailing slash from the base URL only', () => {
    setHelperUrl('http://host:3000/');
    expect(getHelperBaseUrl()).toBe('http://host:3000');
    expect(getHelperUrl()).toBe('http://host:3000/');
  });

  it('keeps a stored URL without a slash', () => {
    setHelperUrl('http://host:3000');
    expect(getHelperBaseUrl()).toBe('http://host:3000');
  });
});

describe('hasStoredServer', () => {
  afterEach(() => {
    storage.remove(STORAGE_KEYS.HELPER_URL);
    storage.remove(STORAGE_KEYS.HELPER_TOKEN);
  });

  it('is false on a fresh device and after only opening the setup wizard', () => {
    expect(hasStoredServer()).toBe(false);
    setHelperToken('made-by-the-wizard');
    expect(hasStoredServer()).toBe(false);
  });

  it('is false for the default address without a token', () => {
    setHelperUrl('http://localhost:3000');
    expect(hasStoredServer()).toBe(false);
  });

  it('is true for an entered address and for a paired server on this device', () => {
    setHelperUrl('http://nas:3000');
    expect(hasStoredServer()).toBe(true);
    setHelperUrl('http://localhost:3000');
    setHelperToken('key');
    expect(hasStoredServer()).toBe(true);
  });
});
