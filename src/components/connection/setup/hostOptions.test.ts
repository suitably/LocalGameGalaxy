import { describe, expect, it } from 'vitest';
import de from '../../../../public/locales/de/translation.json';
import en from '../../../../public/locales/en/translation.json';
import {
  detectHostVariant,
  findVariant,
  HOST_OPTIONS,
  HOST_VARIANTS,
  variantsOf,
} from './hostOptions';

const detect = (userAgent: string, rest: { native?: boolean; touchPoints?: number } = {}) =>
  detectHostVariant({
    native: false,
    android: userAgent.includes('Android'),
    touchPoints: 0,
    userAgent,
    ...rest,
  });

describe('detectHostVariant', () => {
  it.each([
    ['Mozilla/5.0 (Linux; Android 15; Pixel 8) Chrome/140 Mobile', 'android'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148', 'ios'],
    ['Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/605.1.15 Mobile Safari/605.1.15', 'linux_phone'],
    ['Mozilla/5.0 (X11; Linux x86_64) Chrome/140', 'linux'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140', 'win'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605', 'mac'],
  ])('%s is %s', (userAgent, expected) => {
    expect(detect(userAgent)).toBe(expected);
  });

  it('takes the Android app for Android whatever its web view says', () => {
    expect(detect('Mozilla/5.0 (X11; Linux x86_64)', { native: true })).toBe('android');
  });

  it('tells an iPad from a Mac by its touch screen', () => {
    expect(detect('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', { touchPoints: 5 })).toBe(
      'ios',
    );
  });

  it('never suggests the always-on server', () => {
    const suggested = ['Android', 'iPhone', 'Mac', 'Win', 'X11; Linux', ''].map((ua) => detect(ua));
    expect(suggested.map((id) => findVariant(id).option)).not.toContain('always_on');
  });
});

describe('HOST_VARIANTS', () => {
  it('has one entry per id and at least one per option', () => {
    expect(new Set(HOST_VARIANTS.map((v) => v.id)).size).toBe(HOST_VARIANTS.length);
    for (const option of HOST_OPTIONS) expect(variantsOf(option).length).toBeGreaterThan(0);
  });

  it.each([
    ['de', de.server.setup],
    ['en', en.server.setup],
  ])('has every text it names in %s', (_lang, setup) => {
    const names: Record<string, string> = setup.names;
    const downloads: Record<string, string> = setup.downloads;
    const guides: Record<string, Record<string, string>> = setup.guides;
    for (const variant of HOST_VARIANTS) {
      if ('key' in variant.name) expect(names[variant.name.key]).toBeTruthy();
      if (variant.kind !== 'guide') continue;
      for (const step of ['get', 'start', 'pair']) expect(guides[variant.guide][step]).toBeTruthy();
      for (const { label } of variant.downloads) expect(downloads[label]).toBeTruthy();
    }
  });
});
