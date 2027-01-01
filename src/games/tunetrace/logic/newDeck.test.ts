import { expect, it } from 'vitest';
import { parseCard } from './cards';
import { newDeck, withCard } from './newDeck';

const EMPTY = { name: '', region: 'de', code: '' };

it('makes a deck from name, region and code', () => {
  const fields = { name: ' Party ', region: 'DE ', code: ' ZZZZ0001 ' };
  expect(newDeck(fields)).toEqual({ id: 'zzzz0001', name: 'Party', region: 'de' });
  // The cards of some decks name only the region.
  expect(newDeck({ ...fields, code: '' })).toEqual({ id: 'de', name: 'Party', region: 'de' });
  for (const wrong of [{ name: ' ' }, { region: '' }, { region: 'd-e' }, { code: 'a/b' }])
    expect(newDeck({ ...fields, ...wrong })).toBeNull();
});

it.each([
  ['www.hitstergame.com/nl/zzzz0001/00012', { region: 'nl', code: 'zzzz0001' }],
  ['www.hitstergame.com/nl/00012', { region: 'nl', code: '' }],
  ['https://app.hitsternordics.com/resources/songs/12', { region: 'nordics', code: '' }],
  // A short code does not say which region.
  ['ZZZZ0001/12', { region: 'de', code: 'zzzz0001' }],
])('fills in what the card %s says, and the deck has the code of the card', (code, filled) => {
  const card = parseCard(code)!;
  const fields = withCard({ ...EMPTY, name: 'Party' }, card);
  expect(fields).toEqual({ name: 'Party', ...filled });
  expect(newDeck(fields)?.id).toBe(card.deck);
});
