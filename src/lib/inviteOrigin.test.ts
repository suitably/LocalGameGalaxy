import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getCustomInviteOrigin, inviteOrigin, setCustomInviteOrigin } from './inviteOrigin';
import { storage, STORAGE_KEYS } from './storage';

const KEY = STORAGE_KEYS.MELODIQ_HOST_BASE_URL;
let app = 'https://app.example';
vi.mock('./secondScreen', () => ({ shareOrigin: () => app }));

beforeEach(() => {
  app = 'https://app.example';
});
afterEach(() => storage.remove(KEY));

describe('inviteOrigin', () => {
  it('is the address of this app unless the user set one', () => {
    expect(inviteOrigin()).toBe('https://app.example');
    setCustomInviteOrigin(' http://192.168.1.5:5173/some/page ');
    expect(inviteOrigin()).toBe('http://192.168.1.5:5173');
    setCustomInviteOrigin('');
    expect(inviteOrigin()).toBe('https://app.example');
    expect(storage.get(KEY)).toBe('');
  });

  it('does not take the default that older versions stored for a choice', () => {
    storage.set(KEY, 'https://localhost'); // the Android app stored its own origin
    expect(inviteOrigin()).toBe('https://app.example');
    storage.set(KEY, 'https://app.example');
    expect(getCustomInviteOrigin()).toBe('');
  });

  it('ignores what is no web address', () => {
    for (const value of ['nonsense', 'javascript:alert(1)', 'ftp://a.example']) {
      storage.set(KEY, value);
      expect(inviteOrigin()).toBe('https://app.example');
    }
  });
});
