import { describe, expect, it } from 'vitest';
import { ACCENT_QUERIES, ACCENT_SONGS } from '../../../lib/utils/searchText.fixture';
import {
  deckRows,
  filterRows,
  freeNumber,
  hasCard,
  nextRow,
  scanForEntry,
  searchRows,
  type DeckRow,
} from './deckRows';
import type { Deck, Song } from './types';

const song = (title: string, youtubeId: string, more: Partial<Song> = {}): Song => ({
  title,
  artist: 'Someone',
  year: '1990',
  youtubeId,
  ...more,
});
const listed = song('Señorita Nada', 'aaaaaaaaaaa', { year: undefined });
const deck: Deck = {
  id: 'zzzz0001',
  cards: {
    '00012': song('Twelve', 'ccccccccccc', { original: song('Eleven', 'ccccccccccc') }),
    '00002': listed,
    '00020': song('99 Things', 'ddddddddddd', { added: { deck: 'zzzz0001', number: '00020' } }),
    '00006': song('Entered', 'eeeeeeeeeee', { added: { deck: 'zzzz0001', number: '00006' } }),
  },
  incomplete: { '00004': song('Silent', ''), '00006': song('Listed without video', '') },
  removed: { '00003': song('Gone', 'fffffffffff', { year: undefined }) },
};
const rows = deckRows(deck, new Set(['ccccccccccc', 'fffffffffff']));
const numbers = (some: readonly DeckRow[]) => some.map(({ number }) => Number(number));

it('lists every card by number with what it needs and how it differs', () => {
  expect(rows.map(({ number, change, problems }) => [Number(number), change, problems])).toEqual([
    [2, null, ['no_year']],
    [3, 'removed', []],
    [4, null, ['no_video']],
    [6, 'added', []],
    [12, 'corrected', ['unplayable']],
    [20, 'added', []],
  ]);
  expect(rows[3].song.title).toBe('Entered');
});

it('filters by what needs work', () => {
  expect(filterRows(rows, 'all')).toBe(rows);
  expect(numbers(filterRows(rows, 'no_video'))).toEqual([4]);
  expect(numbers(filterRows(rows, 'unplayable'))).toEqual([12]);
  expect(numbers(filterRows(rows, 'no_year'))).toEqual([2]);
  expect(numbers(filterRows(rows, 'changed'))).toEqual([3, 6, 12, 20]);
});

it('searches title, artist and number', () => {
  const find = (query: string) => numbers(searchRows(rows, query));
  expect(find(' ')).toHaveLength(6);
  expect(find('senorita someone')).toEqual([2]);
  expect(find('2')).toEqual([2, 20]);
  expect(find('00002')).toEqual([2]);
  expect(find('99')).toEqual([20]);
  expect(find('nothing')).toEqual([]);
});

it.each(ACCENT_QUERIES)('finds "%s" with or without its accents (#2537)', (query, id) => {
  const cards = ACCENT_SONGS.map(({ title, artist }, i) => [
    String(i + 1).padStart(5, '0'),
    song(title, 'aaaaaaaaaaa', { artist }),
  ]);
  const accentRows = deckRows({ id: 'zzzz0001', cards: Object.fromEntries(cards) }, new Set());
  const expected = ACCENT_SONGS.findIndex((s) => s.id === id) + 1;
  expect(numbers(searchRows(accentRows, query))).toEqual([expected]);
});

it('looks up a query of signs only as typed', () => {
  const band = { '00001': song('Heart', 'aaaaaaaaaaa', { artist: '!!!' }) };
  const signRows = deckRows({ ...deck, cards: { ...deck.cards, ...band } }, new Set());
  expect(numbers(searchRows(signRows, '!!!'))).toEqual([1]);
});

describe('one card after the other', () => {
  it('goes on to the next card, past those taken out', () => {
    expect(nextRow(rows, '00002')?.number).toBe('00004');
    expect(nextRow(filterRows(rows, 'changed'), '00002')?.number).toBe('00006');
    expect(nextRow(rows, '00020')).toBeUndefined();
  });

  it('offers numbers without a card', () => {
    expect(freeNumber(rows)).toBe('00021');
    expect(freeNumber([])).toBe('00001');
    expect(freeNumber(rows, '00001')).toBe('00003');
    expect(freeNumber(rows, '00003')).toBe('00005');
    expect(freeNumber(rows, '99999')).toBeUndefined();
    expect(hasCard(rows, '00002')).toBe(true);
    expect(hasCard(rows, '00003')).toBe(false);
  });

  it('knows from a scanned code whether there is something to enter', () => {
    const scan = (code: string) => scanForEntry(code, deck, rows);
    const url = 'https://www.hitstergame.com/de/zzzz0001';
    expect(scan('hello')).toEqual({ type: 'no_card' });
    expect(scan('zzzz0002/1')).toEqual({ type: 'other_deck' });
    expect(scan(`${url}/00012`)).toEqual({ type: 'known', number: '00012' });
    const card = { deck: 'zzzz0001', number: '00007', region: 'de' };
    expect(scan(`${url}/00007`)).toEqual({ type: 'enter', card, song: undefined });
    expect(scan('zzzz0001/4')).toMatchObject({ type: 'enter', song: { title: 'Silent' } });
    expect(scan('zzzz0001/3')).toMatchObject({ type: 'enter', song: { title: 'Gone' } });
  });
});
