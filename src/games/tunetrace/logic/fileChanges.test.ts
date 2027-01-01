import { expect, it } from 'vitest';
import { parseDeckCards } from './deckFiles';
import { countChanges, findChanges } from './fileChanges';
import type { Song } from './types';

const HEADER = 'Card#,Title,Artist,Year,URL,Hashed Info';
const id = (letter: string) => letter.repeat(11);
/** `1 A 1990`: card 1 with song A, whose video follows from its title; `1 A/b`: another video. */
const row = (line: string) => {
  const [number, name, year = '1990', hash = 'h'] = line.split(' ');
  const [title, video = title] = name.split('/');
  return `${number},${title},X,${year},${video === '-' ? '' : `https://youtu.be/${id(video)}`},${hash}`;
};
const csv = (...lines: string[]) => `${[HEADER, ...lines.map(row)].join('\n')}\n`;
const song = (title: string, year = '1990', video = title): Song => ({
  title,
  artist: 'X',
  year,
  youtubeId: video && id(video),
});
/** What is found in `file` when the collection had the versions `history`, oldest first. */
const find = (file: string, ...history: string[]) =>
  findChanges({ id: 'zzzz0001', ...parseDeckCards(file) }, file, history);
const NOTHING = { corrections: [], added: [], removed: [] };

const V1 = csv('1 A', '2 B', '3 C');

it('takes every card of a deck the collection does not have as new', () => {
  const found = find(csv('1 A', '2 B'));
  expect(found).toEqual({
    ...NOTHING,
    text: '',
    added: [
      { number: '00001', song: song('A') },
      { number: '00002', song: song('B') },
    ],
  });
  expect(countChanges(found)).toBe(2);
});

it('finds corrected, new, removed and replaced cards', () => {
  const list = csv('1 A', '2 B', '3 C', '5 E', '6 F');
  const found = find(csv('1 A 1985', '2 Z', '4 D', '5 E', '6 F'), list);
  expect(found).toEqual({
    text: list,
    corrections: [{ listed: song('A'), song: song('A', '1985') }],
    added: [
      { number: '00002', song: song('Z') },
      { number: '00004', song: song('D') },
    ],
    removed: [
      { number: '00002', song: song('B') },
      { number: '00003', song: song('C') },
    ],
  });
});

it('does not take what the collection changed for changes of the user', () => {
  // Corrected, replaced, removed and added there since.
  const V2 = csv('1 A 1970', '2 Z', '4 D');
  expect(find(V1, V1, V2)).toEqual({ ...NOTHING, text: V2 });
  // Next to a change of the user.
  const found = find(csv('1 A', '2 B', '3 C 1985'), V1, csv('1 A 1970', '2 Z', '3 C', '4 D'));
  expect(found).toMatchObject({
    corrections: [{ listed: song('C'), song: song('C', '1985') }],
    added: [],
    removed: [],
  });
});

it('offers nothing of an old list whose changes the collection has accepted', () => {
  const file = csv('1 A 1985', '2 B 1986', '3 C 1987');
  // The collection had changed card 1 of V0 and added card 4 before it took the changes.
  const V0 = csv('1 A 1985', '2 B', '3 C');
  const changed = csv('1 A 1970', '2 B', '3 C', '4 D');
  const accepted = csv('1 A 1970', '2 B 1986', '3 C 1987', '4 D');
  expect(find(file, V0, changed, accepted)).toEqual({ ...NOTHING, text: accepted });
});

it('offers a card the collection had once if the deck is from a newer list', () => {
  // The list grew: without card 4 it is not the first version, which has no card 5 either.
  const V2 = csv('1 A', '2 B 1970', '3 C', '4 D', '5 E');
  expect(find(csv('1 A', '2 B 1970', '3 C', '5 E'), V1, V2)).toMatchObject({
    corrections: [],
    removed: [{ number: '00004', song: song('D') }],
  });
});

it('leaves what both have changed to the collection, but keeps the rest of the song', () => {
  const V2 = csv('1 A 1970', '2 Z', '3 C');
  expect(find(csv('1 A 1985', '2 B 1985', '3 C'), V1, V2)).toEqual({ ...NOTHING, text: V2 });
  expect(find(csv('1 A/f', '2 B', '3 C'), V1, V2)).toMatchObject({
    corrections: [{ listed: song('A', '1970'), song: song('A', '1970', 'f') }],
  });
});

it('does not compare with an edition somebody else entered on their own', () => {
  const list = csv('1 P', '2 Q');
  expect(find(csv('1 A', '2 B', '3 C'), list)).toEqual({
    ...NOTHING,
    text: list,
    added: [{ number: '00003', song: song('C') }],
  });
});

it('does not take the cards a partly entered edition lacks for removed', () => {
  const list = csv('1 A', '2 B', '3 C', '4 D', '5 E');
  // The only cards both have are the same, or there are none.
  expect(find(csv('1 A', '2 B'), list)).toEqual({ ...NOTHING, text: list });
  expect(find(csv('1 A', '6 F'), list)).toEqual({
    ...NOTHING,
    text: list,
    added: [{ number: '00006', song: song('F') }],
  });
  expect(find(csv('6 F'), list)).toMatchObject({ removed: [], added: [{ number: '00006' }] });
});

it('tells versions with the same songs apart by their other columns', () => {
  const old = csv('1 A 1990 old', '2 B');
  const file = csv('1 A 1990 new', '2 B 1985');
  // Both have one song that differs; card 2 is the one the user has changed.
  const mended = csv('1 A 1990 new', '2 B 1970');
  expect(find(file, old, mended)).toMatchObject({
    corrections: [{ listed: song('B', '1970'), song: song('B', '1985') }],
  });
});

it('enters a video for a card that had none, and never takes a video away', () => {
  const list = csv('1 A/-', '2 B', '3 C', '4 D');
  expect(find(csv('1 A', '2 B/-', '3 C', '4 D'), list)).toEqual({
    ...NOTHING,
    text: list,
    added: [{ number: '00001', song: song('A') }],
  });
});

it('keeps a new card without a video in the list, as nobody can submit it', () => {
  const found = find(csv('1 A', '2 B', '3 C', '4 D/-'), V1);
  expect(found).toMatchObject(NOTHING);
  expect(parseDeckCards(found.text)).toEqual({
    ...parseDeckCards(V1),
    incomplete: { '00004': song('D', '1990', '') },
  });
});

it('passes over a version with a broken file', () => {
  expect(find(V1, `${HEADER}\n1,"A`, V1)).toEqual({ ...NOTHING, text: V1 });
});
