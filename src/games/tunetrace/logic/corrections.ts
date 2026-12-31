/**
 * Songs the user corrected on this device, and the report for everyone else
 * [ID: GAME-TUNETRACE-CORRECTIONS]
 */
import { publicAppLink } from '../../../lib/publicAppUrl';
import { getYouTubeVideoId } from '../../../modules/youtube';
import { editCsv } from './csv';
import { DECK_SOURCE_URL } from './deckSource';
import type { Correction, Deck, Song } from './types';

/**
 * Names a song as the list has it. Loading the deck again keeps the correction, and it ends by
 * itself once the list has another video or title for the card.
 */
export const correctionId = ({ youtubeId, title }: Song): string => `${youtubeId} ${title}`;

/** The song as the list has it, without the user's correction. */
export const listedSong = (song: Song): Song => song.original ?? song;

export function applyCorrections(
  decks: readonly Deck[],
  corrections: readonly Correction[],
): Deck[] {
  if (!corrections.length) return [...decks];
  const byId = new Map(corrections.map(({ id, song }) => [id, song]));
  const correct = (song: Song): Song => {
    const fixed = byId.get(correctionId(song));
    return fixed ? { ...song, ...fixed, original: song } : song;
  };
  return decks.map((deck) => ({
    ...deck,
    cards: Object.fromEntries(
      Object.entries(deck.cards).map(([number, song]) => [number, correct(song)]),
    ),
  }));
}

export const youtubeUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;

/** The decks with the song, as the list has it, and its cards there. */
export function decksOfSong(song: Song, decks: readonly Deck[]) {
  const id = correctionId(listedSong(song));
  return decks.flatMap((deck) => {
    const cards = Object.entries(deck.cards)
      .filter(([, other]) => correctionId(listedSong(other)) === id)
      .map(([number]) => Number(number));
    return cards.length ? [{ deck, cards }] : [];
  });
}

/** What the correction changes, for the people who keep the collection; so in English. */
export function reportText(song: Song, decks: readonly Deck[]): { title: string; body: string } {
  const before = listedSong(song);
  const rows = [
    ['Title', before.title, song.title],
    ['Artist', before.artist, song.artist],
    ['Year', before.year ?? '', song.year ?? ''],
    ['URL', youtubeUrl(before.youtubeId), youtubeUrl(song.youtubeId)],
  ]
    .filter(([, old, now]) => old !== now)
    .map((row) => `| ${row.map((cell) => cell.replaceAll('|', '\\|')).join(' | ')} |`);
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
    `Corrected by a player in [TuneTrace](${publicAppLink('games/tunetrace')}).`,
  ].join('\n');
  return { title: `Correct ${before.artist} - ${before.title}`, body };
}

/** A new GitHub issue for the deck collection, filled in; the user reads and sends it there. */
export const reportUrl = (song: Song, decks: readonly Deck[]): string =>
  `${DECK_SOURCE_URL}/issues/new?${new URLSearchParams(reportText(song, decks))}`;

/** The deck file with the song corrected on each of its cards, and nothing else changed. */
export function correctDeckCsv(csv: string, song: Song, videoTitle: string): string {
  const before = listedSong(song);
  return editCsv(csv, (row) => {
    if (row.Title !== before.title || getYouTubeVideoId(row.URL) !== before.youtubeId) return null;
    return {
      ...(song.title !== before.title && { Title: song.title }),
      ...(song.artist !== before.artist && { Artist: song.artist }),
      ...(song.year !== before.year && { Year: song.year ?? '' }),
      ...(song.youtubeId !== before.youtubeId && {
        URL: youtubeUrl(song.youtubeId),
        'Youtube-Title': videoTitle,
      }),
    };
  });
}
