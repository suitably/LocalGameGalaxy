import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { correctDeckCsv, reportUrl } from './corrections';
import { loadDecks, saveCorrection, saveDecks } from './library';
import { drawFromPlaylist, replaceSong } from './round';
import type { Deck, Song } from './types';

const WRONG: Song = { title: 'A | B', artist: 'X', year: '1990', youtubeId: 'abcdefghijk' };
const OTHER: Song = { title: 'Other', artist: 'X', youtubeId: 'abcdefghijk' };
const RIGHT: Song = { ...WRONG, year: undefined, youtubeId: 'bcdefghijkl' };
const decks: Deck[] = [
  { id: 'a', name: 'First', cards: { '00001': WRONG, '00002': OTHER } },
  { id: 'b', name: 'Second', cards: { '00012': WRONG } },
];
const songs = async () => (await loadDecks()).map(({ cards }) => Object.values(cards));

it('keeps a correction for every card of the song, also after loading the deck again', async () => {
  await saveDecks(decks);
  await saveCorrection(WRONG, RIGHT);
  await saveDecks(decks);
  const fixed = { ...RIGHT, original: WRONG };
  expect(await songs()).toEqual([[fixed, OTHER], [fixed]]);

  // Correcting again starts from the list's song, not from the first correction.
  await saveCorrection(fixed, { ...fixed, youtubeId: 'cdefghijklm' });
  expect((await songs())[1][0]).toMatchObject({ youtubeId: 'cdefghijklm', original: WRONG });

  // The list was mended: its song counts.
  const mended = { ...WRONG, youtubeId: 'defghijklmn' };
  await saveDecks([{ id: 'b', name: 'Second', cards: { '00012': mended } }]);
  expect((await songs())[1]).toEqual([mended]);

  await saveCorrection(fixed, null);
  expect((await songs())[0]).toEqual([WRONG, OTHER]);
});

it('fills in a report with what changed and the cards it is about', () => {
  const fixed = { ...RIGHT, original: WRONG };
  const url = new URL(
    reportUrl(fixed, [
      { id: 'a', name: 'First', cards: { '00001': fixed, '00002': OTHER } },
      { id: 'b', cards: { '00012': fixed } },
    ]),
  );
  expect(url.origin + url.pathname).toBe(
    'https://github.com/andygruber/songseeker-hitster-playlists/issues/new',
  );
  expect(url.searchParams.get('title')).toBe('Correct X - A | B');
  expect(url.searchParams.get('body')).toBe(`| | Now | Correct |
| --- | --- | --- |
| Year | 1990 |  |
| URL | https://www.youtube.com/watch?v=abcdefghijk | https://www.youtube.com/watch?v=bcdefghijkl |

Cards:
- First (\`a\`), card 1
- b (\`b\`), card 12

Corrected by a player in [TuneTrace](https://games.nexumia.de/games/tunetrace).`);
});

it('counts the corrected song as heard', () => {
  const round = drawFromPlaylist({ id: 'a', cards: { '00001': WRONG } }, ['zzzzzzzzzzz'], () => 0)!;
  expect(replaceSong(round, RIGHT)).toMatchObject({
    song: RIGHT,
    played: ['zzzzzzzzzzz', 'bcdefghijkl'],
  });
});

it('changes only the cells of the song in the deck file', () => {
  const file = (row: string) =>
    `\uFEFFCard#,Title,Artist,Year,URL,Hash,Youtube-Title,ISRC\r\n${row}\r\n2,"Other, ""x""",X,1990,https://youtu.be/abcdefghijk,h2,"T",\r\n`;
  const before = file('1,A | B,"X",1990,https://youtu.be/abcdefghijk,h1,Old,I');
  expect(correctDeckCsv(before, { ...RIGHT, original: WRONG }, 'New, "live"')).toBe(
    file('1,A | B,"X",,https://www.youtube.com/watch?v=bcdefghijkl,h1,"New, ""live""",I'),
  );
  const mended = file('1,A | B,X,1990,https://youtu.be/zzzzzzzzzzz,h1,Old,I');
  expect(correctDeckCsv(mended, { ...RIGHT, original: WRONG }, '')).toBe(mended);
});
