/**
 * The changes of the user in the text of a deck file [ID: GAME-TUNETRACE-CHANGE-CSV]
 */
import { addToDeckCsv, type VideoInfo } from './additions';
import { cardNumber } from './cards';
import {
  changedFields,
  correct,
  correctDeckCsv,
  correctionId,
  songOfCorrection,
} from './corrections';
import { editCsv, removeCsvRows, type CsvRecord } from './csv';
import { parseDeckCards } from './deckFiles';
import type { DeckChanges, Song } from './types';

export type FileChanges = Pick<DeckChanges, 'corrections' | 'cards' | 'removals'>;

const numberOf = (row: CsvRecord) => cardNumber(row['Card#'] ?? '');

const cardsIn = (csv: string): Partial<Record<string, Song>> => {
  const { cards, incomplete } = parseDeckCards(csv);
  return { ...incomplete, ...cards };
};

/** The removals of cards that still have the song the user saw. */
function validRemovals(base: string, removals: FileChanges['removals']) {
  const listed = cardsIn(base);
  return removals.filter(({ number, id }) => {
    const song = listed[number];
    return song && correctionId(song) === id;
  });
}

/**
 * The deck file with the changes and nothing else changed. `base` is the collection's own file
 * when `csv` already holds changes of the user, which these replace. A change of something the
 * collection has changed itself is left out.
 */
export function changeDeckCsv(
  csv: string,
  base: string,
  { corrections, cards, removals }: FileChanges,
  videos: ReadonlyMap<string, VideoInfo>,
): string {
  const corrected = corrections.reduce((file, correction) => {
    const video = videos.get(correction.song.youtubeId) ?? null;
    return correctDeckCsv(file, base, songOfCorrection(correction), video);
  }, csv);

  // A new card in the place of one that was taken out keeps the row.
  const added = new Map(cards.map((card) => [card.number, card]));
  const gone = new Set(validRemovals(base, removals).map(({ number }) => number));
  const isGone = (row: CsvRecord) => gone.has(numberOf(row));
  const now = cardsIn(corrected);
  const cleared = editCsv(corrected, (row) => {
    const card = isGone(row) && added.get(numberOf(row));
    // Unless the row has the new song already, its other columns are about the old one.
    if (!card || now[card.number]?.youtubeId === card.song.youtubeId) return null;
    return Object.fromEntries(
      Object.keys(row)
        .filter((name) => name !== 'Card#')
        .map((name) => [name, '']),
    );
  });
  const without = removeCsvRows(cleared, (row) => isGone(row) && !added.has(numberOf(row)));
  return cards.length ? addToDeckCsv(without, removeCsvRows(base, isGone), cards, videos) : without;
}

/** The changes that `after` has and the collection's own file does not have yet. */
export function changesIn(after: string, base: string, changes: FileChanges): FileChanges {
  const listed = cardsIn(base);
  const now = cardsIn(after);
  const isNow = (number: string, song: Parameters<typeof changedFields>[0]) => {
    const card = now[number];
    return card !== undefined && !changedFields(card, song).length;
  };
  return {
    corrections: changes.corrections.filter((correction) =>
      Object.entries(listed).some(([number, song]) => {
        if (!song || correctionId(song) !== correction.id) return false;
        const wanted = correct(song, correction);
        return changedFields(wanted, song).length > 0 && isNow(number, wanted);
      }),
    ),
    cards: changes.cards.filter(({ number, song }) => {
      const before = listed[number];
      return isNow(number, song) && !(before && !changedFields(before, song).length);
    }),
    removals: validRemovals(base, changes.removals).filter(({ number, id }) => {
      const card = now[number];
      return !card || correctionId(card) !== id;
    }),
  };
}
