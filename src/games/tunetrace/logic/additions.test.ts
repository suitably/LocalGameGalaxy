import { describe, expect, it } from 'vitest';
import {
  additionIssueUrls,
  additionsFor,
  additionsText,
  addToCatalogue,
  addToDeckCsv,
} from './additions';
import { csvRecords } from './csv';
import type { AddedCard, Deck } from './types';

const card = (number: string, over: Partial<AddedCard> = {}): AddedCard => ({
  deck: 'zzzz0001',
  number,
  region: 'de',
  deckName: 'My edition',
  song: { title: 'Invented, "one"', artist: 'Nobody', year: '1990', youtubeId: 'abcdefghijk' },
  ...over,
});
const URL_A = 'https://www.youtube.com/watch?v=abcdefghijk';
const videos = new Map([['abcdefghijk', { title: 'Video', hash: 'h' }]]);

describe('additionsFor', () => {
  it('leaves out what the list has and decks the collection could not name', () => {
    const listed: Deck = { id: 'zzzz0001', name: 'Listed', cards: { '00001': card('00001').song } };
    const shortCode = card('00003', { deck: 'homemade', region: undefined });
    const known = additionsFor([listed], [card('00001'), card('00002'), shortCode]);
    expect(known).toEqual([
      { deck: 'zzzz0001', name: 'Listed', region: 'de', isNew: false, cards: [card('00002')] },
    ]);
  });

  it('takes the region from any card of the deck', () => {
    const cards = [card('00001', { region: undefined }), card('00002')];
    expect(additionsFor([], cards)).toMatchObject([{ region: 'de', isNew: true, cards }]);
  });
});

describe('addToDeckCsv', () => {
  it('writes a new file', () => {
    expect(addToDeckCsv('', '', [card('00012')], videos)).toBe(
      'Card#,Title,Artist,Year,URL,Hashed Info,Youtube-Title\n' +
        `12,"Invented, ""one""",Nobody,1990,${URL_A},h,Video\n`,
    );
  });

  it.each([
    ['\r\n', '\r\n'],
    ['\n', '\n'],
    ['\r\n', ''],
  ])('follows column order and line ends (%j, last %j) of the file', (newline, last) => {
    const row = '\uFEFFCard#,Artist,Title,URL,ISRC,Youtube-Title,Year,Hashed Info';
    const before = `${row}${newline}1,X,"T",https://youtu.be/bcdefghijkl,I,V,1980,o`;
    expect(addToDeckCsv(before + last, before + last, [card('00002')], videos)).toBe(
      `${before}${newline}2,Nobody,"Invented, ""one""",${URL_A},,Video,1990,h${last}`,
    );
  });

  it('leaves a card the collection has alone, but fills one without a usable video', () => {
    const base = 'Card#,Title,Artist,Year,URL\n1,T,X,1980,https://youtu.be/bcdefghijkl\n2,T,X,,\n';
    expect(addToDeckCsv(base, base, [card('00001')], videos)).toBe(base);
    expect(addToDeckCsv(base, base, [card('00002')], videos)).toBe(
      base.replace('2,T,X,,', `2,"Invented, ""one""",Nobody,1990,${URL_A}`),
    );
  });

  it('brings a card of the open pull request up to date instead of doubling it', () => {
    const sent = addToDeckCsv('', '', [card('00001')], videos);
    expect(addToDeckCsv(sent, '', [card('00001')], new Map())).toBe(sent);
    const song = { ...card('00001').song, title: 'B', youtubeId: 'bcdefghijkl' };
    const again = addToDeckCsv(sent, '', [card('00001', { song }), card('00002')], new Map());
    expect(csvRecords(again)).toMatchObject([
      { 'Card#': '1', Title: 'B', 'Hashed Info': '', 'Youtube-Title': '' },
      { 'Card#': '2' },
    ]);
  });
});

it('adds an edition to the catalogue once', () => {
  const edition = { file: 'hitster-de-zzzz0001.csv', name: 'One, two' };
  const after = addToCatalogue('File,Game\na.csv,A\n', [edition]);
  expect(after).toBe('File,Game\na.csv,A\nhitster-de-zzzz0001.csv,"One, two"\n');
  expect(addToCatalogue(after, [edition])).toBe(after);
});

describe('the report', () => {
  it('names the new edition and its cards', () => {
    expect(additionsText(additionsFor([], [card('00012')]))).toEqual({
      title: 'Add My edition',
      body: `### My edition (\`zzzz0001\`)

New edition: file \`hitster-de-zzzz0001.csv\`, with a line in \`playlists.csv\`.

\`\`\`csv
Card#,Title,Artist,Year,URL
12,"Invented, ""one""",Nobody,1990,${URL_A}
\`\`\`

Added by a player in [TuneTrace](https://games.nexumia.de/games/tunetrace).`,
    });
  });

  it('says in the title what is added to known decks', () => {
    const deck: Deck = { id: 'zzzz0001', name: 'Listed', cards: {} };
    const other: Deck = { id: 'zzzz0002', name: 'Other', cards: {} };
    const title = (cards: AddedCard[]) => additionsText(additionsFor([deck, other], cards)).title;
    const one = card('00001');
    expect(title([one])).toBe('Add card 1 to Listed');
    expect(title([one, card('00002')])).toBe('Add 2 cards to Listed');
    expect(title([one, card('00002', { deck: 'zzzz0002' })])).toBe('Add cards to 2 decks');
  });

  it('spreads many cards over several issues without losing one', () => {
    const cards = Array.from({ length: 80 }, (_, i) => card(String(i + 1).padStart(5, '0')));
    const urls = additionIssueUrls(additionsFor([], cards));
    expect(urls.length).toBeGreaterThan(1);
    expect(Math.max(...urls.map((url) => url.length))).toBeLessThanOrEqual(7500);
    const numbers = urls.flatMap((url) =>
      [...new URL(url).searchParams.get('body')!.matchAll(/^(\d+),/gm)].map(([, n]) => Number(n)),
    );
    expect(numbers).toEqual(cards.map(({ number }) => Number(number)));
  });
});
