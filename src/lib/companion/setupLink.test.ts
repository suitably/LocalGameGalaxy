// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  getHelperToken,
  getHelperUrl,
  isHelperActive,
  setHelperActive,
  setHelperToken,
  setHelperUrl,
} from './companionSettings';
import { applyServerSetup, buildSetupLink, planServerSetup, takeServerSetup } from './setupLink';

const HOME = 'http://192.168.1.20:3000';
const OTHER = 'https://other.example';

beforeEach(() => {
  setHelperUrl(HOME);
  setHelperToken('home-key');
  setHelperActive(false);
});
afterEach(() => localStorage.clear());

describe('buildSetupLink', () => {
  it('keeps address and key in the fragment, which no web server sees', () => {
    const link = new URL(
      buildSetupLink('https://app.test/', { serverUrl: `${HOME}/`, token: 'a+b&c' }),
    );
    expect(`${link.origin}${link.pathname}${link.search}`).toBe('https://app.test/');
    expect(takeServerSetup(link)).toEqual({
      setup: { serverUrl: HOME, token: 'a+b&c' },
      rest: { search: '', hash: '' },
    });
  });
});

describe('takeServerSetup', () => {
  const take = (path: string) => takeServerSetup(new URL(path, 'https://app.test'));
  const encoded = encodeURIComponent(OTHER);

  it.each([
    [`/?serverUrl=${encoded}&token=k`, '', ''],
    [`/games/melodiq?role=client&helperUrl=${encoded}&apiKey=k#x`, '?role=client', '#x'],
    [`/?lng=de#serverUrl=${encoded}&token=k&a=b`, '?lng=de', '#a=b'],
  ])('takes the setup out of %s and leaves the rest', (path, search, hash) => {
    expect(take(path)).toEqual({ setup: { serverUrl: OTHER, token: 'k' }, rest: { search, hash } });
  });

  it('takes a key alone for the server in use', () => {
    expect(take('/?token=k')?.setup).toEqual({ serverUrl: HOME, token: 'k' });
  });

  it.each(['javascript:alert(1)', 'ftp://nas', 'http://user:pw@nas', 'nas'])(
    'removes the address %s and offers no server',
    (address) => {
      const taken = take(`/?helperUrl=${encodeURIComponent(address)}&token=k`);
      expect(taken).toEqual({ setup: null, rest: { search: '', hash: '' } });
    },
  );

  it.each([
    '/',
    '/games/melodiq?role=client',
    '/party#/party?room=ABC123&key=k&token=t',
    '/#token=t',
    // the pot page's own parameter, not a server for this device
    `/games/drawpot/p/x?server=${encoded}`,
  ])('finds none in %s', (path) => {
    expect(take(path)).toBeNull();
  });
});

describe('planServerSetup', () => {
  it('asks before any server but the one in use and one on this device', () => {
    expect(planServerSetup({ serverUrl: OTHER })).toBe('confirm');
    expect(planServerSetup({ serverUrl: OTHER, token: 'k' })).toBe('confirm');
    expect(planServerSetup({ serverUrl: HOME })).toBe('apply');
    expect(planServerSetup({ serverUrl: 'http://localhost:3000' })).toBe('apply');
  });
});

describe('applyServerSetup', () => {
  const stored = () => [getHelperUrl(), getHelperToken(), isHelperActive()];

  it('drops the key of the previous server when the link brings none', () => {
    applyServerSetup({ serverUrl: OTHER });
    expect(stored()).toEqual([OTHER, '', true]);
  });

  it('keeps the key for the same server and takes a new one', () => {
    applyServerSetup({ serverUrl: HOME });
    expect(stored()).toEqual([HOME, 'home-key', true]);
    applyServerSetup({ serverUrl: OTHER, token: 'k' });
    expect(stored()).toEqual([OTHER, 'k', true]);
  });
});
