import { describe, expect, it } from 'vitest';
import {
  compareVersions,
  hasNews,
  loadReleases,
  loadUnreleased,
  releasesSince,
  releaseVersion,
  shortVersion,
  splitForSheet,
  splitHighlights,
  splitLead,
  type Release,
  type ReleaseItemType,
} from './releases';

const release = (version: string, ...types: ReleaseItemType[]): Release => ({
  version,
  date: '2026-01-01',
  items: types.map((type, i) => ({ type, en: `${type} ${i}`, de: `${type} ${i}` })),
});
const versions = (list: Release[]) => list.map((r) => r.version);

const LIST = [
  release('1.10.0', 'added'),
  release('1.9.1', 'fixed'),
  release('1.9.0', 'changed'),
  release('1.2.0', 'added'),
];

describe('which releases are new since a version', () => {
  it('are all newer ones, newest first, compared by number and not by text', () => {
    expect(versions(releasesSince(LIST, '1.9.0'))).toEqual(['1.10.0', '1.9.1']);
    expect(versions(releasesSince(LIST, '1.2.0'))).toEqual(['1.10.0', '1.9.1', '1.9.0']);
  });

  it('includes them when the old version has no entry of its own', () => {
    expect(versions(releasesSince(LIST, '1.4.7'))).toEqual(['1.10.0', '1.9.1', '1.9.0']);
  });

  it('is empty for the newest and for a later version', () => {
    expect(releasesSince(LIST, '1.10.0')).toEqual([]);
    expect(releasesSince(LIST, '2.0.0')).toEqual([]);
  });

  it('is no news when it is only fixes', () => {
    expect(hasNews([release('1.0.1', 'fixed', 'security')])).toBe(false);
    expect(hasNews([release('1.0.1', 'fixed'), release('1.1.0', 'fixed', 'changed')])).toBe(true);
    expect(hasNews([])).toBe(false);
  });
});

describe('what the sheet shows', () => {
  it('starts with the new releases and keeps the others for later', () => {
    const { shown, earlier } = splitForSheet(LIST, '1.9.0');
    expect(versions(shown)).toEqual(['1.10.0', '1.9.1']);
    expect(versions(earlier)).toEqual(['1.9.0', '1.2.0']);
  });

  it('shows the newest release when nothing is new or the version is not known', () => {
    expect(versions(splitForSheet(LIST, '1.10.0').shown)).toEqual(['1.10.0']);
    expect(versions(splitForSheet(LIST, null).shown)).toEqual(['1.10.0']);
    expect(splitForSheet([], null)).toEqual({ shown: [], earlier: [] });
  });

  it('has three highlights, new things before changes before fixes', () => {
    const { top, rest } = splitHighlights(
      release('1.0.0', 'fixed', 'changed', 'security', 'added', 'changed', 'added').items,
    );
    expect(top.map((i) => i.en)).toEqual(['added 3', 'added 5', 'changed 1']);
    expect(rest.map((i) => i.en)).toEqual(['changed 4', 'fixed 0', 'security 2']);
  });

  it('splits the bold start of a line', () => {
    expect(splitLead('**Dice:** roll them.')).toEqual({ lead: 'Dice:', rest: 'roll them.' });
    expect(splitLead('Roll them.')).toEqual({ lead: '', rest: 'Roll them.' });
  });
});

it('reads and shortens versions', () => {
  expect(releaseVersion('1.6.0 (ab12cd34)')).toBe('1.6.0');
  expect(releaseVersion('1.6.0+57 (ab12cd34)')).toBe('1.6.0');
  expect(releaseVersion('dev')).toBeNull();
  expect(shortVersion('1.6.0')).toBe('1.6');
  expect(shortVersion('1.10.0')).toBe('1.10');
  expect(shortVersion('1.6.2')).toBe('1.6.2');
});

it('ships a list in order, with a short text in both languages', async () => {
  const list = await loadReleases();
  const unreleased = await loadUnreleased();
  const sorted = [...list].sort((a, b) => compareVersions(b.version, a.version));
  expect(versions(list)).toEqual(versions(sorted));
  for (const item of [...unreleased, ...list.flatMap((r) => r.items)]) {
    for (const text of [item.en, item.de]) {
      expect(text).toBeTruthy();
      expect(text.replaceAll('*', '').length).toBeLessThanOrEqual(120);
    }
  }
});
