import { describe, expect, it } from 'vitest';
import type { SongMeta } from '../db';
import { appendCarried, carriedQueue, matchCarried, QUEUE_CARRY_MAX_AGE_MS } from './queueCarry';

const song = (id: string, over: Partial<SongMeta> = {}): SongMeta => ({
  id,
  title: `Title ${id}`,
  artist: 'Artist',
  ...over,
});
const entry = (id: string, s: SongMeta) => ({ id, song: s, addedAt: 1 });

describe('carriedQueue', () => {
  it('puts the playing song first and keeps the order of the queue', () => {
    const items = carriedQueue(
      {
        at: 1000,
        nowPlaying: song('now', { requester: 'Alex' }),
        queue: [entry('a', song('1')), entry('b', song('2'))],
      },
      2000,
    );
    expect(items.map((i) => i.song.id)).toEqual(['now', '1', '2']);
    expect(items[0].requester).toBe('Alex');
  });

  it('gives nothing for a missing, undated or old copy', () => {
    const queue = [entry('a', song('1'))];
    expect(carriedQueue(null, 0)).toEqual([]);
    expect(carriedQueue({ queue, nowPlaying: null }, 0)).toEqual([]);
    expect(carriedQueue({ at: 0, queue, nowPlaying: null }, QUEUE_CARRY_MAX_AGE_MS + 1)).toEqual(
      [],
    );
  });

  it('drops broken entries from the network', () => {
    const queue = [entry('a', { id: 'x' } as SongMeta), null as never];
    expect(carriedQueue({ at: 1, queue, nowPlaying: null }, 1)).toEqual([]);
  });
});

describe('matchCarried', () => {
  const library = [
    song('1'),
    song('other-id', { usdbId: 7, title: 'Renamed' }),
    song('mine', { title: 'Same Song', artist: 'The Band' }),
  ];

  it('matches by id, USDB number, then artist and title, and counts the rest', () => {
    const { matched, missing } = matchCarried(
      [
        entry('a', song('1')),
        entry('b', song('2', { usdbId: 7 })),
        entry('c', song('3', { title: ' same song ', artist: 'the band' })),
        entry('d', song('4')),
      ],
      library,
    );
    expect(matched.map((i) => [i.id, i.song.id])).toEqual([
      ['a', '1'],
      ['b', 'other-id'],
      ['c', 'mine'],
    ]);
    expect(missing).toBe(1);
  });
});

describe('appendCarried', () => {
  it('appends behind the own queue and skips entries already there', () => {
    const own = [entry('a', song('1'))];
    const next = appendCarried(own, [entry('a', song('1')), entry('b', song('2'))]);
    expect(next.map((i) => i.id)).toEqual(['a', 'b']);
    expect(appendCarried(own, own)).toBe(own);
  });
});
