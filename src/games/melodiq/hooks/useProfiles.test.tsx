// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { readLastSingers, writeLastSingers } from '../logic/lastSingers';
import type { UserProfile } from '../types';
import { loadOrCreateProfiles, useProfiles } from './useProfiles';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const t = (key: string, options?: { n: number }) => (options ? `Player ${options.n}` : key);
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t }),
}));

let api: ReturnType<typeof useProfiles>;
let root: Root;
function Probe() {
  const result = useProfiles();
  useEffect(() => {
    api = result;
  });
  return null;
}
const mount = () => {
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Probe />));
};
const stored = () => storage.getJson<UserProfile[]>(STORAGE_KEYS.PROFILES, []);
const nameAndHue = () => stored().map((p) => [p.name, p.hue]);

beforeEach(() => storage.clear());
afterEach(() => act(() => root?.unmount()));

describe('first start', () => {
  it('stores one default profile', () => {
    mount();
    expect(nameAndHue()).toEqual([['Player 1', 190]]);
    expect(api.profiles).toEqual(stored());
  });

  it('migrates both legacy players', () => {
    storage.set(STORAGE_KEYS.MELODIQ_P1_NAME, 'Anna');
    storage.set(STORAGE_KEYS.MELODIQ_P1_HUE, '40');
    storage.set(STORAGE_KEYS.MELODIQ_P2_NAME, 'Ben');
    mount();
    expect(nameAndHue()).toEqual([
      ['Anna', 40],
      ['Ben', 120],
    ]);
  });

  it('names the first player when only the second one was set', () => {
    storage.set(STORAGE_KEYS.MELODIQ_P2_NAME, 'Ben');
    mount();
    expect(nameAndHue()).toEqual([
      ['Player 1', 190],
      ['Ben', 120],
    ]);
  });

  it('falls back when a legacy hue is corrupt', () => {
    storage.set(STORAGE_KEYS.MELODIQ_P1_NAME, 'Anna');
    storage.set(STORAGE_KEYS.MELODIQ_P1_HUE, 'abc');
    mount();
    expect(nameAndHue()).toEqual([['Anna', 190]]);
  });
});

describe('loadOrCreateProfiles', () => {
  it('leaves stored profiles alone and replaces an empty list', () => {
    const anna = [{ id: 'a', name: 'Anna', hue: 40 }];
    storage.setJson(STORAGE_KEYS.PROFILES, anna);
    expect(loadOrCreateProfiles(t as never)).toEqual(anna);
    storage.setJson(STORAGE_KEYS.PROFILES, []);
    expect(loadOrCreateProfiles(t as never)).toHaveLength(1);
    expect(stored()).toHaveLength(1);
  });
});

describe('deleteProfile', () => {
  it('also forgets the singer among the last singers', () => {
    storage.setJson(STORAGE_KEYS.PROFILES, [
      { id: 'a', name: 'Anna', hue: 40 },
      { id: 'b', name: 'Ben', hue: 190 },
    ]);
    writeLastSingers([
      { sourceType: 'mic', sourceId: 'm1', profileId: 'a' },
      { sourceType: 'mic', sourceId: 'm2', profileId: 'b' },
    ] as never);
    mount();
    act(() => api.deleteProfile('a'));
    expect(stored().map((p) => p.id)).toEqual(['b']);
    expect(JSON.stringify(readLastSingers())).not.toContain('"a"');
  });
});
