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

/** Whether the player has the handicap, also on the shared timeline or for a veto. */
export const isDecadeEnough = ({ players }: TimelineTable, playerId: string): boolean =>
  !!players.find(({ id }) => id === playerId)?.decadeIsEnough;

const decadeOf = (year: string) => Math.floor(Number(year) / 10);

/** Whether a song next to the gap is from the same decade, like 1980 to 1989. */
const isSameDecade = (timeline: readonly DatedSong[], gap: number, year: string): boolean =>
  [timeline[gap - 1], timeline[gap]].some(
    (neighbour) => neighbour && decadeOf(neighbour.year) === decadeOf(year),
  );

/** Whether `playerId`, on turn or with a veto, is right with a gap of the timeline of this turn. */
export function isRightFor(turn: RevealedTurn, playerId: string, gap: number): boolean {
  const { song } = turn;
  if (!isDated(song)) return false;
  const songs = timelineOf(turn, turn.playerId);
  return (
    isRightGap(songs, gap, song.year) ||
    (isDecadeEnough(turn, playerId) && isSameDecade(songs, gap, song.year))
  );
}

/** Read from the song every time, so a year corrected after the solution counts. */
export function verdictOf(turn: RevealedTurn): Verdict {
  const { song, gap, playerId } = turn;
  // Out of time is a wrong place, whatever the year turns out to be.
  if (gap === 'late') return 'wrong';
  if (gap === null || !isDated(song)) return 'void';
  return isRightFor(turn, playerId, gap) ? 'right' : 'wrong';
}

/** The gap behind all songs up to this year. */
const gapOfYear = (songs: readonly DatedSong[], year: string): number =>
  songs.filter((song) => Number(song.year) <= Number(year)).length;

/**
 * How many songs of the timeline are left of the song once it is placed right; null when it is not.
 * With only the decade right that is not the chosen gap, so that the timeline stays in year order.
 */
export function positionOf(turn: RevealedTurn): number | null {
  const { song, gap } = turn;
  if (typeof gap !== 'number' || !isDated(song) || verdictOf(turn) !== 'right') return null;
  const songs = timelineOf(turn, turn.playerId);
  return isRightGap(songs, gap, song.year) ? gap : gapOfYear(songs, song.year);
}

export const insertAt = (songs: readonly DatedSong[], song: DatedSong, gap: number) => [
  ...songs.slice(0, gap),
  song,
  ...songs.slice(gap),
];

/** Sorts a song with a known year in, behind those of the same year. */
export const insertByYear = (songs: readonly DatedSong[], song: DatedSong) =>
  insertAt(songs, song, gapOfYear(songs, song.year));
