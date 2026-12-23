// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { applyScannedLink } from './scannedLink';

const stored = () =>
  [STORAGE_KEYS.HELPER_URL, STORAGE_KEYS.HELPER_ACTIVE, STORAGE_KEYS.HELPER_TOKEN].map((key) =>
    storage.get(key),
  );
const updated = vi.fn();

beforeEach(() => {
  storage.remove(STORAGE_KEYS.HELPER_URL);
  storage.remove(STORAGE_KEYS.HELPER_ACTIVE);
  storage.remove(STORAGE_KEYS.HELPER_TOKEN);
  updated.mockClear();
  window.addEventListener('melodiq_settings_updated', updated);
});
afterEach(() => {
  window.removeEventListener('melodiq_settings_updated', updated);
  vi.restoreAllMocks();
});

describe('applyScannedLink', () => {
  it('stores the helper setup of the link and returns the path to open', () => {
    const path =
      '/games/melodiq?role=client&helperUrl=http%3A%2F%2F192.168.1.100%3A5000&token=secret_abc#x';
    expect(applyScannedLink(`http://192.168.1.100:3000${path}`)).toBe(path);
    expect(stored()).toEqual(['http://192.168.1.100:5000', 'true', 'secret_abc']);
    expect(updated).toHaveBeenCalledOnce();
  });

  it('takes `apiKey` when there is no token', () => {
    expect(applyScannedLink('http://localhost:3000/client?apiKey=my_key')).toBe(
      '/client?apiKey=my_key',
    );
    expect(stored()).toEqual(['', '', 'my_key']);
  });

  it('keeps the fragment of a party room link and changes no setup', () => {
    const path = '/party#/party?room=ABC123&key=k';
    expect(applyScannedLink(`https://app.test${path}`)).toBe(path);
    expect(stored()).toEqual(['', '', '']);
    expect(updated).not.toHaveBeenCalled();
  });

  it('returns null for text that is no link', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(applyScannedLink('not-a-valid-url-format')).toBeNull();
    expect(error).toHaveBeenCalled();
  });
});
