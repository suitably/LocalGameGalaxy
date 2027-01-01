import { expect, it } from 'vitest';
import { changeDeckCsv, changesIn, type FileChanges } from './changeCsv';
import { correctionId, correctionOf } from './corrections';
import { removeCsvRows } from './csv';
import type { RemovedCard, Song } from './types';

const link = (id: string) => `https://www.youtube.com/watch?v=${id}`;
const HEADER = '\uFEFFCard#,Title,Artist,Year,URL,Hashed Info,Youtube-Title,ISRC\r\n';
const row = (number: number, title: string, video: string, year = '1990') =>
  `${number},${title},"X",${year},${link(video)},h${number},V${number},I${number}\r\n`;
const song = (title: string, youtubeId: string, year = '1990'): Song => ({
  title,
  artist: 'X',
  year,
  youtubeId,
});
const [ONE, TWO, THREE] = ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc'];
const BASE = HEADER + row(1, 'One', ONE) + row(2, 'Two', TWO) + row(3, 'Three', THREE);

const removal = (number: string, was: Song): RemovedCard => ({
  deck: 'zzzz0001',
  number,
  id: correctionId(was),
  song: was,
});
const card = (number: string, entered: Song) => ({
  deck: 'zzzz0001',
  number,
  deckName: 'Known',
  song: entered,
});
const NONE: FileChanges = { corrections: [], cards: [], removals: [] };
const NEW = song('New', 'ddddddddddd', '2001');
const ALL: FileChanges = {
  corrections: [correctionOf(song('One', ONE), song('One', ONE, '1985'))],
  cards: [card('00004', NEW)],
  removals: [removal('00002', song('Two', TWO))],
};
const VIDEOS = new Map([['ddddddddddd', { title: 'Clip', hash: 'n' }]]);
const change = (csv: string, changes: FileChanges, base = BASE) =>
  changeDeckCsv(csv, base, changes, VIDEOS);
const NEW_CELLS = `New,X,2001,${link('ddddddddddd')},n,Clip,\r\n`;

it('corrects, adds and removes cards and leaves every other row as it is', () => {
  const after = change(BASE, ALL);
  expect(after).toBe(
    `${HEADER}${row(1, 'One', ONE, '1985')}${row(3, 'Three', THREE)}4,${NEW_CELLS}`,
  );
  expect(changesIn(after, BASE, ALL)).toEqual(ALL);
  // Sent again on top of the open pull request.
  expect(change(after, ALL)).toBe(after);
  expect(changesIn(after, BASE, ALL)).toEqual(ALL);
});

it('puts another song for a card that was taken out into its row', () => {
  const changes = {
    ...NONE,
    cards: [card('00002', NEW)],
    removals: [removal('00002', song('Two', TWO))],
  };
  const after = change(BASE, changes);
  // Nothing about the old song stays, such as its ISRC.
  expect(after).toBe(BASE.replace(row(2, 'Two', TWO), `2,${NEW_CELLS}`));
  expect(changesIn(after, BASE, changes)).toEqual(changes);
  expect(change(after, changes)).toBe(after);
  // The removal was in the open pull request before.
  const without = change(BASE, { ...NONE, removals: changes.removals });
  expect(change(without, changes)).toBe(`${without}2,${NEW_CELLS}`);
});

it('leaves out what the collection has changed itself', () => {
  const base =
    HEADER + row(1, 'One', ONE, '1984') + row(2, 'Mended', TWO) + row(4, 'Theirs', THREE);
  expect(change(base, ALL, base)).toBe(base);
  expect(changesIn(base, base, ALL)).toEqual(NONE);
  // It has the changes already.
  const accepted = change(BASE, ALL);
  expect(change(accepted, ALL, accepted)).toBe(accepted);
  expect(changesIn(accepted, accepted, ALL)).toEqual(NONE);
});

it('removes a card without a video', () => {
  const base = 'Card#,Title,Artist,Year,URL\n1,One,X,,\n2,Two,X,,\n';
  const removals = [removal('00001', { title: 'One', artist: 'X', youtubeId: '' })];
  expect(change(base, { ...NONE, removals }, base)).toBe(
    'Card#,Title,Artist,Year,URL\n2,Two,X,,\n',
  );
});

it('removes rows with their line end, wherever they are', () => {
  const remove = (text: string, ...names: string[]) =>
    removeCsvRows(text, (record) => names.includes(record.A));
  expect(remove('A,B\n1,"x\ny"\n2,\n3,z', '1')).toBe('A,B\n2,\n3,z');
  expect(remove('A,B\r\n1,x\r\n2,y\r\n3,z', '2', '3')).toBe('A,B\r\n1,x');
  expect(remove('A,B\n1,x\n\n2,y\n', '1', '2')).toBe('A,B\n\n');
  expect(remove('A,B\n1,x\n', '9')).toBe('A,B\n1,x\n');
  expect(remove('', '1')).toBe('');
});
