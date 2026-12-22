import { afterEach, describe, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '../storageCore';
import { getHelperBaseUrl, getHelperUrl, setHelperUrl } from './companionSettings';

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
