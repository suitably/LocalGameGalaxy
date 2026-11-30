import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const stored = vi.hoisted(() => new Map<string, string>());

vi.mock('../../../lib/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/storage')>()),
  storage: {
    get: (key: string, fallback = '') => stored.get(key) ?? fallback,
    getJson: (_key: string, fallback: unknown) => fallback,
    set: (key: string, value: string) => stored.set(key, value),
  },
}));

import { STORAGE_KEYS } from '../../../lib/storage';
import {
  consumeHelperSetupFromUrl,
  readHelperSetupParams,
  withHelperSetup,
} from './helperSetupUrl';
import { loadSettings } from './settingsStorage';

function stubLocation(search: string) {
  const replaceState = vi.fn();
  vi.stubGlobal('window', {
    location: { search, pathname: '/melodiq', hash: '#/library' },
    history: { replaceState },
  });
  return replaceState;
}

describe('helper setup from the URL', () => {
  beforeEach(() => stored.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('reads the helper URL and the token (token wins over apiKey)', () => {
    expect(readHelperSetupParams('?helperUrl=http%3A%2F%2Fpi%3A3000&token=a&apiKey=b')).toEqual({
      helperUrl: 'http://pi:3000',
      token: 'a',
    });
    expect(readHelperSetupParams('?apiKey=b')).toEqual({ helperUrl: null, token: 'b' });
    expect(readHelperSetupParams('?role=client')).toBeNull();
    expect(readHelperSetupParams('')).toBeNull();
  });

  it('leaves the settings object alone without a helper URL', () => {
    const settings = loadSettings();
    expect(withHelperSetup(settings, null)).toBe(settings);
    expect(withHelperSetup(settings, { helperUrl: null, token: 't' })).toBe(settings);
  });

  it('gives the first render the settings that load after the setup is stored', () => {
    const search = '?role=client&helperUrl=http%3A%2F%2Fpi%3A3000&apiKey=secret';
    const replaceState = stubLocation(search);
    const firstRender = withHelperSetup(loadSettings(), readHelperSetupParams(search));

    expect(consumeHelperSetupFromUrl()).toBe(true);

    expect(firstRender).toEqual(loadSettings());
    expect(firstRender.helperUrl).toBe('http://pi:3000');
    expect(firstRender.enableHelper).toBe(true);
    expect(stored.get(STORAGE_KEYS.HELPER_TOKEN)).toBe('secret');
    expect(replaceState).toHaveBeenCalledWith({}, '', '/melodiq?role=client#/library');
  });

  it('touches nothing when the URL carries no setup', () => {
    const replaceState = stubLocation('?role=client');
    expect(consumeHelperSetupFromUrl()).toBe(false);
    expect(stored.size).toBe(0);
    expect(replaceState).not.toHaveBeenCalled();
  });
});
