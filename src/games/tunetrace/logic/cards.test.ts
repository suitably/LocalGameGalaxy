import { describe, expect, it } from 'vitest';
import { lookUpCard, parseCard } from './cards';
import type { Deck, Song } from './types';

const song: Song = { title: 'T', artist: 'A', youtubeId: 'abcdefghijk' };
const deck: Deck = { id: 'aaaa0007', cards: { '00012': song } };

describe('parseCard', () => {
  it.each([
    ['https://www.hitstergame.com/de/aaaa0007/00012', 'aaaa0007'],
    ['www.hitstergame.com/de-aaaa0007/12', 'aaaa0007'],
    ['http://hitstergame.com/pl/AAAE0001/12/', 'aaae0001'],
    ['hitstergame.com/de-at/aaaa0007/00012?x=1', 'aaaa0007'],
    ['https://www.hitstergame.com/de/00012', 'de'],
    ['https://www.hitstergame.com/de-de/00012', 'de'],
    ['https://www.hitstergame.com/de/aaaa0002/00012', 'de'],
    ['https://app.hitsternordics.com/resources/songs/12', 'nordics'],
    [' aaaa0007/12 ', 'aaaa0007'],
  ])('reads %s', (code, id) => {
    expect(parseCard(code)).toEqual({ deck: id, number: '00012' });
  });

  it.each([
    '',
    'https://example.com/aaaa0007/00012',
    'https://hitstergame.com.example.com/de/aaaa0007/00012',
    'https://www.hitstergame.com/de',
    'WIFI:S:home;;',
  ])('refuses %s', (code) => {
    expect(parseCard(code)).toBeNull();
  });
});

it('looks a card up and tells what is missing', () => {
  const look = (code: string) => lookUpCard(code, [deck]);
  expect(look('aaaa0007/12')).toEqual({ type: 'song', song });
  expect(look('hello')).toEqual({ type: 'no_card' });
  expect(look('bbbb0001/12')).toEqual({ type: 'unknown_deck', deck: 'bbbb0001' });
  expect(look('aaaa0007/13')).toEqual({ type: 'unknown_song', number: '00013' });
});
