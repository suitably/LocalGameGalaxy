import { describe, expect, it } from 'vitest';
import { ACCENT_QUERIES, ACCENT_SONGS } from '../utils/searchText.fixture';
import type { PullItemState, PullManifestItem } from './libraryShareApi';
import {
  filterItems,
  formatBytes,
  groupCode,
  itemKey,
  minutesLeft,
  normalizeCode,
  pullProgress,
  selectionOf,
  toggleAll,
  toggleKey,
} from './libraryShareLogic';

const item = (id: string, over: Partial<PullManifestItem> = {}): PullManifestItem => ({
  kind: 'song',
  id,
  title: `Title ${id}`,
  creator: 'Band',
  folder: `Band - ${id}`,
  files: 2,
  bytes: 1000,
  folderExists: false,
  ...over,
});

const state = (id: string, over: Partial<PullItemState>): PullItemState => ({
  kind: 'song',
  id,
  title: id,
  status: 'pending',
  bytesDone: 0,
  bytesTotal: 100,
  error: null,
  ...over,
});

describe('formatBytes', () => {
  it('picks the unit and one decimal below 100', () => {
    expect(formatBytes(0, 'en')).toBe('0 B');
    expect(formatBytes(1023, 'en')).toBe('1,023 B');
    expect(formatBytes(1536, 'en')).toBe('1.5 KB');
    expect(formatBytes(150 * 1024 * 1024, 'en')).toBe('150 MB');
    expect(formatBytes(2.5 * 1024 ** 3, 'de')).toBe('2,5 GB');
    expect(formatBytes(-5, 'en')).toBe('0 B');
  });
});

describe('selection', () => {
  const items = [item('a'), item('b', { kind: 'tabletop' }), item('c', { bytes: 5 })];

  it('keys an item by kind and id', () => {
    expect(itemKey(items[1])).toBe('tabletop:b');
  });

  it('toggles one key without changing the input', () => {
    const empty = new Set<string>();
    const one = toggleKey(empty, 'song:a');
    expect([...one]).toEqual(['song:a']);
    expect(empty.size).toBe(0);
    expect(toggleKey(one, 'song:a').size).toBe(0);
  });

  it('toggles all listed items and keeps other choices', () => {
    const other = new Set(['song:zzz']);
    const all = toggleAll(other, items);
    expect(all.size).toBe(4);
    expect([...toggleAll(all, items)]).toEqual(['song:zzz']);
    expect(toggleAll(new Set(['song:a']), items).size).toBe(3);
    expect(toggleAll(other, []).size).toBe(1);
  });

  it('sums only chosen items the manifest still lists', () => {
    const chosen = selectionOf(items, new Set(['song:a', 'song:c', 'song:gone']));
    expect(chosen.items.map((i) => i.id)).toEqual(['a', 'c']);
    expect(chosen.bytes).toBe(1005);
  });

  it('filters by title or creator', () => {
    expect(filterItems(items, '  ')).toHaveLength(3);
    const named = [item('x', { title: 'Blue Moon' }), item('y', { title: 'Red Moon' })];
    expect(filterItems(named, 'BLUE').map((i) => i.id)).toEqual(['x']);
    expect(filterItems(named, 'band red').map((i) => i.id)).toEqual(['y']);
    expect(filterItems(items, 'band')).toHaveLength(3);
    expect(filterItems([item('x', { creator: null })], 'null')).toHaveLength(0);
  });

  it.each(ACCENT_QUERIES)('finds "%s" with or without its accents (#2437, #2483)', (query, id) => {
    const accented = ACCENT_SONGS.map((s) => item(s.id, { title: s.title, creator: s.artist }));
    expect(filterItems(accented, query).map((i) => i.id)).toEqual([id]);
  });
});

describe('pullProgress', () => {
  it('is empty for no job', () => {
    expect(pullProgress([])).toMatchObject({ percent: 0, finished: false });
  });

  it('counts bytes, with ended items as complete', () => {
    const progress = pullProgress([
      state('a', { status: 'present', bytesDone: 0 }),
      state('b', { status: 'running', bytesDone: 50 }),
      state('c', { status: 'pending' }),
      state('d', { status: 'error', bytesDone: 10, error: 'x' }),
    ]);
    expect(progress.percent).toBe(62);
    expect(progress.finished).toBe(false);
    expect(progress.counts).toMatchObject({ present: 1, running: 1, pending: 1, error: 1 });
  });

  it('is finished when every item ended, also with empty files', () => {
    const progress = pullProgress([
      state('a', { status: 'done', bytesTotal: 0 }),
      state('b', { status: 'cancelled' }),
    ]);
    expect(progress).toMatchObject({ percent: 100, finished: true });
  });

  it('never exceeds the total of an item', () => {
    expect(pullProgress([state('a', { status: 'running', bytesDone: 500 })]).percent).toBe(100);
  });
});

describe('codes and time', () => {
  it('groups and normalizes a code', () => {
    expect(groupCode('abcdef0123456789abcdef01')).toBe('abcd ef01 2345 6789 abcd ef01');
    expect(normalizeCode(' ABCD ef01\t2345 ')).toBe('abcdef012345');
    expect(normalizeCode(groupCode('abcdef0123'))).toBe('abcdef0123');
  });

  it('rounds minutes up and stops at zero', () => {
    expect(minutesLeft(120_000, 0)).toBe(2);
    expect(minutesLeft(60_001, 0)).toBe(2);
    expect(minutesLeft(0, 5000)).toBe(0);
  });
});
