// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest';
import { appBuildDate, appVersion } from './appVersion';

afterEach(() => (document.head.innerHTML = ''));

it('reads the version and the date of the build from the page (#2593)', () => {
  document.head.innerHTML =
    '<meta name="app-version" content="1.6.0+57 (ab12cd34)">' +
    '<meta name="app-build-date" content="2026-12-31T12:00:00+01:00">';
  expect(appVersion()).toBe('1.6.0+57 (ab12cd34)');
  expect(appBuildDate()).toBe('2026-12-31T12:00:00+01:00');
});

it('is empty on a page that names no build', () => {
  expect(appVersion()).toBe('');
  expect(appBuildDate()).toBe('');
});
