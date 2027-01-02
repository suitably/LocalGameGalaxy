import { beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import type { Score } from '../db';

/** The two tables, in memory: only the Dexie calls the migration makes. */
const tables = vi.hoisted(() => ({
  scores: [] as { id?: number; songId: string }[],
  playlists: [] as { id: string; songs: string[] }[],
}));
vi.mock('../db', () => ({
  default: {
    transaction: (_mode: string, _a: unknown, _b: unknown, run: () => Promise<void>) => run(),
    scores: {
      orderBy: () => ({ uniqueKeys: async () => [...new Set(tables.scores.map((s) => s.songId))] }),
      where: () => ({
        anyOf: (ids: string[]) => ({
          toArray: async () => tables.scores.filter((s) => ids.includes(s.songId)),
        }),
      }),
      bulkPut: async (rows: { id?: number; songId: string }[]) => {
        for (const row of rows) {
          tables.scores = tables.scores.filter((s) => s.id !== row.id);
          tables.scores.push({ ...row, id: row.id ?? 100 + tables.scores.length });
        }
      },
    },
    playlists: {
      toArray: async () => tables.playlists,
      update: async (id: string, patch: { songs: string[] }) => {
        tables.playlists = tables.playlists.map((p) => (p.id === id ? { ...p, ...patch } : p));
      },
    },
  },
}));

import {
  formerSongIds,
  migrateStoredSongIds,
  toCurrentScores,
  toCurrentSongIds,
} from './songIdMigration';

const former = formerSongIds([
  { id: 'new-a', legacyId: 'shared' },
  { id: 'new-b', legacyId: 'shared' },
  { id: 'new-c', legacyId: 'single' },
  { id: 'stored', title: 'id from song.json' },
]);

describe('song ids before #1290', () => {
  it('maps a former id to every song that had it', () => {
    expect([...former]).toEqual([
      ['shared', ['new-a', 'new-b']],
      ['single', ['new-c']],
    ]);
  });

  it('leaves an id alone that a song has now', () => {
    expect(formerSongIds([{ id: 'x' }, { id: 'new', legacyId: 'x' }]).size).toBe(0);
  });

  it('maps the id of a song whose umlauts were not read, beside the older one (#2604)', () => {
    const songs = [{ id: 'new', legacyId: 'old', garbledId: 'garbled' }];
    expect([...formerSongIds(songs)]).toEqual([
      ['old', ['new']],
      ['garbled', ['new']],
    ]);
  });

  it('replaces list entries in place, for all songs, and keeps the rest', () => {
    const ids = ['local:a.txt', 'shared', 'gone', 'single'];
    const next = toCurrentSongIds(ids, former);
    expect(next).toEqual(['local:a.txt', 'new-a', 'new-b', 'gone', 'new-c']);
    expect(toCurrentSongIds(next, former)).toBe(next);
  });

  it('keeps a score for every song that shared the id, the first under its own row', () => {
    const row = { profileId: 'p', score: 5000, date: '2026-01-01', difficulty: 'easy' };
    expect(
      toCurrentScores(
        [
          { id: 7, songId: 'shared', ...row },
          { id: 8, songId: 'single', ...row },
        ],
        former,
      ),
    ).toEqual([
      { id: 7, songId: 'new-a', ...row },
      { songId: 'new-b', ...row },
      { id: 8, songId: 'new-c', ...row },
    ]);
  });
});

describe('data this browser stored before #1290', () => {
  const list = [
    { id: 'new-a', legacyId: 'shared' },
    { id: 'new-b', legacyId: 'shared' },
  ];
  const score = (id: number, songId: string): Score => ({
    id,
    songId,
    profileId: 'p',
    score: 1,
    date: 'd',
  });

  beforeEach(() => {
    tables.scores = [score(1, 'shared'), score(2, 'gone')];
    tables.playlists = [
      { id: 'mine', songs: ['shared', 'local:x'] },
      { id: 'other', songs: ['gone'] },
    ];
    storage.setJson(STORAGE_KEYS.MELODIQ_FAVORITES, ['gone', 'shared']);
  });

  it('moves scores, playlists and favourites once; a second run changes nothing', async () => {
    expect(await migrateStoredSongIds(list)).toBe(true);
    const moved = structuredClone(tables);
    expect(moved.scores.map((s) => s.songId).sort()).toEqual(['gone', 'new-a', 'new-b']);
    expect(moved.playlists.map((p) => p.songs)).toEqual([['new-a', 'new-b', 'local:x'], ['gone']]);
    expect(storage.getJson(STORAGE_KEYS.MELODIQ_FAVORITES, [])).toEqual(['gone', 'new-a', 'new-b']);

    expect(await migrateStoredSongIds(list)).toBe(false);
    expect(tables).toEqual(moved);
  });

  it('leaves everything alone with a server that names no former ids', async () => {
    const before = structuredClone(tables);
    expect(await migrateStoredSongIds([{ id: 'shared' }])).toBe(false);
    expect(tables).toEqual(before);
  });
});
