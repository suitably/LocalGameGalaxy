/**
 * The cards of a deck as rows of the deck editor: what needs work, search and filters
 * [ID: GAME-TUNETRACE-DECK-ROWS]
 */
import { foldLetters } from '../../../lib/utils/searchText';
import { cardNumber, parseCard } from './cards';
import type { Deck, Song, SongCard } from './types';

type RowProblem = 'no_video' | 'unplayable' | 'no_year';

export interface DeckRow {
  /** Five digits. */
  number: string;
  song: Song;
  /** How the card differs from the deck's list. */
  change: 'corrected' | 'added' | 'removed' | null;
  problems: readonly RowProblem[];
}

function problemsOf(song: Song, unplayable: ReadonlySet<string>): RowProblem[] {
  return [
    ...(song.youtubeId ? [] : ['no_video' as const]),
    ...(unplayable.has(song.youtubeId) ? ['unplayable' as const] : []),
    ...(song.year ? [] : ['no_year' as const]),
  ];
}

const changeOf = (song: Song): DeckRow['change'] => {
  if (song.added) return 'added';
  return song.original ? 'corrected' : null;
};

/** Every card by number, also those that cannot be played or were taken out. */
export function deckRows(deck: Deck, unplayable: ReadonlySet<string>): DeckRow[] {
  const removed = deck.removed ?? {};
  const present = { ...deck.incomplete, ...deck.cards };
  return Object.entries({ ...removed, ...present })
    .map(([number, song]): DeckRow => {
      if (!present[number]) return { number, song, change: 'removed', problems: [] };
      return { number, song, change: changeOf(song), problems: problemsOf(song, unplayable) };
    })
    .sort((a, b) => Number(a.number) - Number(b.number));
}

export const ROW_FILTERS = ['all', 'no_video', 'unplayable', 'no_year', 'changed'] as const;
export type RowFilter = (typeof ROW_FILTERS)[number];

export function filterRows(rows: readonly DeckRow[], filter: RowFilter): readonly DeckRow[] {
  if (filter === 'all') return rows;
  if (filter === 'changed') return rows.filter(({ change }) => change);
  return rows.filter(({ problems }) => problems.includes(filter));
}

/** Without accents and letters like ø, so that "royksopp" finds "Røyksopp"; signs stay. */
const plain = (text: string) => foldLetters(text).replace(/\p{M}/gu, '');

/** Rows that have every word of `query` in title or artist, or as the start of their number. */
export function searchRows(rows: readonly DeckRow[], query: string): readonly DeckRow[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return rows;
  return rows.filter(({ number, song }) => {
    const text = plain(`${song.title} ${song.artist}`);
    const isNumber = (word: string) => word === number || String(Number(number)).startsWith(word);
    return words.every((word) => text.includes(word) || isNumber(word));
  });
}

const isPresent = ({ change }: DeckRow) => change !== 'removed';

/** The next card of `rows` to edit after `number`. */
export const nextRow = (rows: readonly DeckRow[], number: string): DeckRow | undefined =>
  rows.find((row) => isPresent(row) && Number(row.number) > Number(number));

/** Whether the deck has a card with this number; one that was taken out does not count. */
export const hasCard = (rows: readonly DeckRow[], number: string): boolean =>
  rows.some((row) => row.number === number && isPresent(row));

const LAST_NUMBER = 99_999;

/** The first number after `number` without a card, or after the last card without `number`. */
export function freeNumber(rows: readonly DeckRow[], number?: string): string | undefined {
  const taken = new Set(rows.filter(isPresent).map((row) => Number(row.number)));
  let free = (number === undefined ? Math.max(0, ...taken) : Number(number)) + 1;
  while (taken.has(free)) free++;
  return free <= LAST_NUMBER ? cardNumber(String(free)) : undefined;
}

type EntryScan =
  | { type: 'enter'; card: SongCard; song?: Song }
  | { type: 'no_card' | 'other_deck' }
  | { type: 'known'; number: string };

/** What a scanned code means while cards are entered one after the other. */
export function scanForEntry(code: string, deck: Deck, rows: readonly DeckRow[]): EntryScan {
  const card = parseCard(code);
  if (!card) return { type: 'no_card' };
  if (card.deck !== deck.id) return { type: 'other_deck' };
  const row = rows.find(({ number }) => number === card.number);
  if (row && isPresent(row) && row.song.youtubeId) return { type: 'known', number: card.number };
  // What the list says about the card is a start.
  return { type: 'enter', card, song: row?.song };
}
