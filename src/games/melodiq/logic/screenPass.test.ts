// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { sessionStorageSafe, STORAGE_KEYS } from '../../../lib/storage';
import { acceptScreenRoute } from '../../../lib/tvPairing';
import { ensureScreenPass, hasScreenPass, readScreenPass, withScreenPass } from './screenPass';
import { buildMelodiqScreenRoute, parseMelodiqScreenRoute } from './tvScreen';

const urlOf = (route: string) => new URL(route, 'https://tv.example');

beforeEach(() => sessionStorageSafe.remove(STORAGE_KEYS.MELODIQ_SCREEN_PASS));

describe('the pass of an invited TV', () => {
  it('stays the same for the session', () => {
    expect(ensureScreenPass()).toMatch(/^[\w-]{22}$/);
    expect(ensureScreenPass()).toBe(ensureScreenPass());
  });

  it('gets from the screen link to the host, outside the query', () => {
    const route = withScreenPass(buildMelodiqScreenRoute('AB12', ['wss://t.example']));
    const url = urlOf(route);
    expect(url.search).not.toContain(ensureScreenPass());
    expect(parseMelodiqScreenRoute(url.searchParams)).toEqual({ partyId: 'AB12' });
    expect(hasScreenPass({ pass: readScreenPass(url.hash) })).toBe(true);
  });

  it('survives the pairing with the TV app', () => {
    const opened = acceptScreenRoute(withScreenPass(buildMelodiqScreenRoute('AB12', [])));
    expect(hasScreenPass({ pass: readScreenPass(urlOf(opened!).hash) })).toBe(true);
  });

  it('is missing in a link without it and refused when wrong', () => {
    for (const hash of ['', '#', '#?pass=', '#?pass=short', '#/x']) {
      expect(readScreenPass(hash)).toBeNull();
    }
    for (const payload of [undefined, null, 'x', {}, { pass: null }, { pass: 'A'.repeat(22) }]) {
      expect(hasScreenPass(payload)).toBe(false);
    }
  });
});
