import { afterEach, describe, expect, it, vi } from 'vitest';
import { scannedLinkPath } from './scannedLink';

afterEach(() => vi.restoreAllMocks());

describe('scannedLinkPath', () => {
  it.each([
    '/games/melodiq?role=client&helperUrl=http%3A%2F%2F192.168.1.100%3A5000&token=abc#x',
    '/party#/party?room=ABC123&key=k',
    '/#serverUrl=http%3A%2F%2F192.168.1.100%3A5000&token=abc',
  ])('returns the path to open for %s', (path) => {
    expect(scannedLinkPath(`https://app.test${path}`)).toBe(path);
  });

  it('returns null for text that is no link', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(scannedLinkPath('not-a-valid-url-format')).toBeNull();
    expect(error).toHaveBeenCalled();
  });
});
