import { describe, expect, it } from 'vitest';
import { normaliseSearchText, queryMatcher } from './searchText';
import { ACCENT_QUERIES, ACCENT_SONGS } from './searchText.fixture';

const matches = (text: string, query: string) => queryMatcher(query)(text);

describe('normaliseSearchText', () => {
  it('drops case, accents, punctuation and extra spaces', () => {
    expect(normaliseSearchText('  Beyoncé –  HALO! ')).toBe('beyonce halo');
    expect(normaliseSearchText('Männer'.normalize('NFD'))).toBe(normaliseSearchText('Männer'));
  });
});

describe('queryMatcher', () => {
  it.each(ACCENT_QUERIES)('finds "%s" with or without its accents (#2437, #2483)', (query, id) => {
    const found = ACCENT_SONGS.filter((s) => matches(`${s.artist} ${s.title}`, query));
    expect(found.map((s) => s.id)).toEqual([id]);
  });

  it('matches every query word, ignoring case, accents and an empty query', () => {
    expect(matches('The Beatles Hey Jude', 'beatles JUDE')).toBe(true);
    expect(matches('Björk Army of Me', 'bjork army')).toBe(true);
    expect(matches('The Beatles Hey Jude', 'beatles yes')).toBe(false);
    expect(matches('anything', ' ')).toBe(true);
  });

  it('looks up a query of signs only as typed', () => {
    expect(matches('!!! Heart of Hearts', '!!!')).toBe(true);
    expect(matches('The Beatles Hey Jude', '!!!')).toBe(false);
  });
});
