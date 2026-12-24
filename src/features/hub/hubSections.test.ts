import { describe, expect, it } from 'vitest';
import type { CatalogEntry } from '../../lib/catalog/types';
import { hubSections, recentGames } from './hubSections';

const entry = (id: string, area: CatalogEntry['area'], modes: CatalogEntry['modes']) =>
  ({
    id,
    area,
    modes,
    kind: 'game',
    titleKey: id,
    title: id,
    descKey: id,
    listing: 'hub',
    launch: { type: 'route', route: `/${id}` },
  }) satisfies CatalogEntry;

const games = [
  entry('wordle', 'puzzle', ['solo']),
  entry('gartic', 'party', ['party_room']),
  entry('kniffel', 'dice', ['pass_and_play', 'party_room']),
];
const tools = [entry('darts', 'party', ['pass_and_play'])];
const ids = (s: ReturnType<typeof hubSections>) =>
  s.map((x) => [x.key, x.entries.map((e) => e.id)]);

describe('hubSections', () => {
  it('groups games by area in area order and puts tools last', () => {
    expect(ids(hubSections(games, tools, 'all', false))).toEqual([
      ['party', ['gartic']],
      ['dice', ['kniffel']],
      ['puzzle', ['wordle']],
      ['tools', ['darts']],
    ]);
  });

  it('filters by area, tools included', () => {
    expect(ids(hubSections(games, tools, 'party', false))).toEqual([
      ['party', ['gartic']],
      ['tools', ['darts']],
    ]);
  });

  it('keeps only party-room games when own devices is on', () => {
    expect(ids(hubSections(games, tools, 'all', true))).toEqual([
      ['party', ['gartic']],
      ['dice', ['kniffel']],
    ]);
    expect(hubSections(games, tools, 'puzzle', true)).toEqual([]);
  });
});

describe('recentGames', () => {
  const all = [...games, ...tools];
  const shown = (recent: string[], entries: CatalogEntry[] = all) =>
    recentGames(recent, entries).map((r) => [r.entry.id, r.saved]);

  it('is empty on a fresh device', () => expect(shown([])).toEqual([]));

  it('keeps the order of play, helpers included, and skips ids without a tile', () => {
    expect(shown(['darts', 'gone', 'wordle'])).toEqual([
      ['darts', false],
      ['wordle', false],
    ]);
  });

  it('shows one row and marks games with a saved state', () => {
    const more = ['a', 'b', 'c', 'd', 'e'].map((id) => ({
      ...entry(id, 'party', ['solo']),
      hasSavedGame: () => id === 'b',
    }));
    expect(shown(['a', 'b', 'c', 'd', 'e'], more)).toEqual([
      ['a', false],
      ['b', true],
      ['c', false],
      ['d', false],
    ]);
  });
});
