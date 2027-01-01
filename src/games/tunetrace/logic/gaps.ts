/**
 * Gaps of a timeline and whether the chosen one is right [ID: GAME-TUNETRACE-GAPS-LOGIC]
 */
import type { DatedSong, RevealedTurn, Song, TimelineTable } from './types';

/** `void`: the song does not count, because nobody chose a gap or it has no year any more. */
export type Verdict = 'right' | 'wrong' | 'void';

export const isDated = (song: Song): song is DatedSong => song.year !== undefined;

/** `gap` is the number of songs left of it. The year of a neighbour is right on both its sides. */
export function isRightGap(timeline: readonly DatedSong[], gap: number, year: string): boolean {
  const wanted = Number(year);
  return (
    timeline.slice(0, gap).every((song) => Number(song.year) <= wanted) &&
    timeline.slice(gap).every((song) => wanted <= Number(song.year))
  );
}

/** The timeline on which a song of this player belongs. */
export const timelineOf = (table: TimelineTable, playerId: string): readonly DatedSong[] =>
  table.mode === 'together'
    ? table.songs
    : (table.players.find(({ id }) => id === playerId)?.songs ?? []);

/** Read from the song every time, so a year corrected after the solution counts. */
export function verdictOf(turn: RevealedTurn): Verdict {
  const { song, gap } = turn;
  if (gap === null || !isDated(song)) return 'void';
  return isRightGap(timelineOf(turn, turn.playerId), gap, song.year) ? 'right' : 'wrong';
}

export const insertAt = (songs: readonly DatedSong[], song: DatedSong, gap: number) => [
  ...songs.slice(0, gap),
  song,
  ...songs.slice(gap),
];

/** Sorts a song with a known year in, behind those of the same year. */
export const insertByYear = (songs: readonly DatedSong[], song: DatedSong) =>
  insertAt(songs, song, songs.filter(({ year }) => Number(year) <= Number(song.year)).length);
