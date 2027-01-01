/**
 * Songs the user corrected on this device, and the report for everyone else
 * [ID: GAME-TUNETRACE-CORRECTIONS]
 */
import type { VideoInfo } from './additions';
import { cardNumber } from './cards';
import { csvRecords, editCsv } from './csv';
import { parseDeckCsv } from './deckFiles';
import { issueUrl, reportedBy, type ReportText } from './issueUrls';
import type { Correction, Deck, Song } from './types';

/**
 * Names a song as the list has it. Loading the deck again keeps the correction; it ends by itself
 * once the list has another video or title for the card.
 */
export const correctionId = ({ youtubeId, title }: Song): string => `${youtubeId} ${title}`;

/** The song as the list has it, without the user's correction. */
export const listedSong = (song: Song): Song => song.original ?? song;

const FIELDS = ['title', 'artist', 'year', 'youtubeId'] as const;
type Fields = Correction['song'];

export const fieldsOf = ({ title, artist, year, youtubeId }: Song): Fields => ({
  title,
  artist,
  year,
  youtubeId,
});

/** `listed`, corrected to `song`. */
export const correctionOf = (listed: Song, song: Song): Correction => ({
  id: correctionId(listed),
  song: fieldsOf(song),
  listed: fieldsOf(listed),
});

/** What the user changed; empty when `song` says the same as `listed`. */
export const changedFields = (song: Fields, listed: Fields) =>
  FIELDS.filter((field) => song[field] !== listed[field]);

/** Not one song with a mended title or another video. */
export const isOtherSong = (a: Fields, b: Fields): boolean =>
  a.title !== b.title && a.youtubeId !== b.youtubeId;

/**
 * `other` with what the user changed. Decks can disagree about a song's year or artist, and the
 * list can be mended later: a value that is not the one the user saw stays.
 */
export function correct(other: Song, { song, listed }: Pick<Correction, 'song' | 'listed'>): Song {
  const fields = changedFields(song, listed).filter((field) => other[field] === listed[field]);
  return { ...other, ...Object.fromEntries(fields.map((field) => [field, song[field]])) };
}

export function applyCorrections(
  decks: readonly Deck[],
  corrections: readonly Correction[],
): Deck[] {
  if (!corrections.length) return [...decks];
  const byId = new Map(corrections.map((correction) => [correction.id, correction]));
  const apply = (song: Song): Song => {
    const correction = byId.get(correctionId(song));
    const fixed = correction ? correct(song, correction) : song;
    return changedFields(fixed, song).length ? { ...fixed, original: song } : song;
  };
  return decks.map((deck) => ({
    ...deck,
    cards: Object.fromEntries(
      Object.entries(deck.cards).map(([number, song]) => [number, apply(song)]),
    ),
  }));
}

/** The corrected song as the decks have it. */
export const songOfCorrection = ({ song, listed }: Correction): Song => ({
  ...song,
  original: listed,
});

export const youtubeUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;

/** The decks whose list has the song, and its cards there. */
export function decksOfSong(song: Song, decks: readonly Deck[]) {
  const id = correctionId(listedSong(song));
  return decks.flatMap((deck) => {
    const cards = Object.entries(deck.cards)
      .filter(([, other]) => !other.added && correctionId(listedSong(other)) === id)
      .map(([number]) => Number(number));
    return cards.length ? [{ deck, cards }] : [];
  });
}

/** Column, old and new value of what the correction changes. */
export function correctedCells(song: Song): string[][] {
  const before = listedSong(song);
  return [
    ['Title', before.title, song.title],
    ['Artist', before.artist, song.artist],
    ['Year', before.year ?? '', song.year ?? ''],
    ['URL', youtubeUrl(before.youtubeId), youtubeUrl(song.youtubeId)],
  ].filter(([, old, now]) => old !== now);
}

/** A line of a Markdown table. */
export const tableRow = (cells: readonly string[]) =>
  `| ${cells.map((cell) => cell.replaceAll('|', '\\|')).join(' | ')} |`;

/** What the correction changes, for the people who keep the collection; so in English. */
export function reportText(song: Song, decks: readonly Deck[]): ReportText {
  const before = listedSong(song);
  const rows = correctedCells(song).map(tableRow);
  const cards = decksOfSong(song, decks).map(
    ({ deck, cards: numbers }) =>
      `- ${deck.name ?? deck.id} (\`${deck.id}\`), card ${numbers.join(', ')}`,
  );
  const body = [
    '| | Now | Correct |',
    '| --- | --- | --- |',
    ...rows,
    '',
    'Cards:',
    ...cards,
    '',
    reportedBy('Corrected'),
  ].join('\n');
  return { title: `Correct ${before.artist} - ${before.title}`, body };
}

/** A new GitHub issue for the deck collection, filled in; the user reads and sends it there. */
export const reportUrl = (song: Song, decks: readonly Deck[]): string =>
  issueUrl(reportText(song, decks));

/**
 * The deck file with the song corrected on each of its cards, and nothing else changed. `base` is
 * the collection's own file when `csv` already holds corrections: it tells which cards have the
 * song, so that a second correction replaces the first. `video` is about the song's video; without
 * it the cells about the old one are emptied.
 */
export function correctDeckCsv(
  csv: string,
  base: string,
  song: Song,
  video: VideoInfo | null,
): string {
  const before = listedSong(song);
  const listedCards = parseDeckCsv(base);
  const nowCards = parseDeckCsv(csv);
  const baseRows = new Map(csvRecords(base).map((row) => [row['Card#'], row]));
  return editCsv(csv, (row) => {
    const number = cardNumber(row['Card#'] ?? '');
    const listed = listedCards[number];
    if (!listed || correctionId(listed) !== correctionId(before)) return null;
    const wanted = correct(listed, { song, listed: before });
    const now: Partial<Song> = nowCards[number] ?? {};
    const listedRow = wanted.youtubeId === listed.youtubeId && baseRows.get(row['Card#']);
    return {
      ...(wanted.title !== now.title && { Title: wanted.title }),
      ...(wanted.artist !== now.artist && { Artist: wanted.artist }),
      ...(wanted.year !== now.year && { Year: wanted.year ?? '' }),
      ...(wanted.youtubeId !== now.youtubeId && {
        URL: youtubeUrl(wanted.youtubeId),
        'Hashed Info': (listedRow ? listedRow['Hashed Info'] : video?.hash) ?? '',
        'Youtube-Title': (listedRow ? listedRow['Youtube-Title'] : video?.title) ?? '',
      }),
    };
  });
}
