import { describe, expect, it } from 'vitest';
import {
  allChanges,
  changeIssueUrls,
  changesOf,
  changesText,
  otherDecks,
  sentNumbers,
  unsentChanges,
} from './changes';
import { correctionId, correctionOf } from './corrections';
import type { AddedCard, Deck, OwnChanges, Song } from './types';

const LISTED: Song = { title: 'A | B', artist: 'X', year: '1990', youtubeId: 'aaaaaaaaaaa' };
const FIXED: Song = { ...LISTED, year: '1985' };
const GONE: Song = { title: 'Gone', artist: 'Y', youtubeId: '' };
const NEW: Song = { title: 'New', artist: 'Z', year: '2001', youtubeId: 'bbbbbbbbbbb' };
const added = (number: string, more: Partial<AddedCard> = {}): AddedCard => ({
  deck: 'zzzz0001',
  number,
  deckName: 'Known',
  song: NEW,
  ...more,
});
const inDeck = (number: string): Song => ({ ...NEW, added: { deck: 'zzzz0001', number } });
const removal = { deck: 'zzzz0001', number: '00002', id: correctionId(GONE) };
const deck: Deck = {
  id: 'zzzz0001',
  name: 'Known',
  cards: { '00001': { ...FIXED, original: LISTED }, '00003': inDeck('00003') },
  removed: { '00002': GONE },
};
const other: Deck = { id: 'zzzz0002', name: 'Other', cards: { '00007': deck.cards['00001'] } };
const own: OwnChanges = {
  corrections: [
    correctionOf(LISTED, FIXED),
    correctionOf({ ...LISTED, title: 'Elsewhere' }, FIXED),
  ],
  // The list has card 9 by now.
  added: [added('00009'), added('00003')],
  removals: [removal, { ...removal, number: '00005' }],
};
const changes = changesOf(deck, own);

it('finds what the user changed in this deck', () => {
  expect(changes).toMatchObject({ deck: 'zzzz0001', name: 'Known', isNew: false });
  expect(changes.corrections).toEqual([own.corrections[0]]);
  expect(changes.cards).toEqual([own.added[1]]);
  expect(changes.removals).toEqual([{ ...removal, song: GONE }]);
  expect(otherDecks(changes, [deck, other])).toEqual(['Other']);
});

it('has nothing to offer for a new deck the collection has no file name for', () => {
  const homemade: Deck = { ...deck, isOwn: true, cards: { '00003': inDeck('00003') }, removed: {} };
  expect(allChanges(changesOf(homemade, own))).toEqual([]);
  const known = { ...own, added: [added('00003', { region: 'de' })] };
  expect(changesOf(homemade, known)).toMatchObject({ isNew: true, region: 'de', cards: [{}] });
});

describe('after submitting', () => {
  const sent = 'https://github.com/o/r/pull/1';

  it('offers only the rest', () => {
    const some = changesOf(deck, {
      ...own,
      corrections: [{ ...own.corrections[0], sent }],
      removals: [{ ...removal, sent }],
    });
    expect(sentNumbers(deck, some)).toEqual(new Set(['00001', '00002']));
    expect(unsentChanges(some)).toEqual({ ...some, corrections: [], removals: [] });
  });

  it('keeps a removal with the new card in its place', () => {
    const replaced = changesOf(
      { ...deck, cards: { '00002': inDeck('00002') } },
      { ...own, added: [added('00002')], removals: [{ ...removal, sent }] },
    );
    expect(unsentChanges(replaced)).toMatchObject({ cards: [{}], removals: [{ sent }] });
    // The card shows the new song, which nobody has yet.
    expect(sentNumbers(deck, replaced)).not.toContain('00002');
  });
});

describe('the report', () => {
  it('names every change', () => {
    expect(changesText(changes, [deck, other])).toEqual({
      title: 'Known: correct 1 song, add 1 card, remove 1 card',
      body: `### Known (\`zzzz0001\`)

**Corrected songs**

| Cards | | Now | Correct |
| --- | --- | --- | --- |
| \`zzzz0001\` 1; \`zzzz0002\` 7 | Year | 1990 | 1985 |

**Cards to remove**

\`\`\`csv
Card#,Title,Artist,Year,URL
2,Gone,Y,,
\`\`\`

**New cards**

\`\`\`csv
Card#,Title,Artist,Year,URL
3,New,Z,2001,https://www.youtube.com/watch?v=bbbbbbbbbbb
\`\`\`

Changed by a player in [TuneTrace](https://games.nexumia.de/games/tunetrace).`,
    });
  });

  it('spreads many changes over several issues without losing one', () => {
    const numbers = Array.from({ length: 80 }, (_, i) => String(i + 10).padStart(5, '0'));
    const many = {
      ...changes,
      cards: numbers.map((number) => added(number)),
      removals: numbers.map((number) => ({ ...removal, number, song: GONE })),
    };
    const urls = changeIssueUrls(many, [deck]);
    expect(urls.length).toBeGreaterThan(1);
    expect(Math.max(...urls.map((url) => url.length))).toBeLessThanOrEqual(7500);
    const bodies = urls.map((url) => new URL(url).searchParams.get('body')!).join('\n');
    expect(bodies.match(/\| Year \|/g)).toHaveLength(1);
    expect(bodies.match(/^\d+,New/gm)).toHaveLength(80);
    expect(bodies.match(/^\d+,Gone/gm)).toHaveLength(80);
  });
});
