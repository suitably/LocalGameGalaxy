import { describe, expect, it } from 'vitest';
import { replaceSong } from './round';
import {
  countFresh,
  isRightGap,
  nextTurn,
  placeSong,
  playersAfter,
  positionOf,
  skipSong,
  startTimelineGame,
  upNext,
  verdictOf,
  winners,
} from './timeline';
import type {
  DatedSong,
  Deck,
  PlacingTurn,
  RevealedTurn,
  Song,
  TimelineGame,
  TimelinePlayer,
} from './types';

const song = (year: number): DatedSong => ({
  title: `T${year}`,
  artist: 'A',
  year: String(year),
  youtubeId: `id${year}`,
});
const deckOf = (...songs: Song[]): Deck => ({
  id: 'd',
  cards: Object.fromEntries(songs.map((s, i) => [String(i).padStart(5, '0'), s])),
});
/** Songs of the years 2000, 2001 …; drawn in this order with `first`. */
const years = (count: number) => deckOf(...Array.from({ length: count }, (_, i) => song(2000 + i)));
const first = () => 0;
const ANNA = { id: 'a', name: 'Anna' };
const BEN = { id: 'b', name: 'Ben' };

const start = (
  deck: Deck,
  players: Omit<TimelinePlayer, 'songs'>[] = [ANNA, BEN],
  target = 3,
): PlacingTurn => {
  const game = startTimelineGame(deck, players, target, first);
  if (!game) throw new Error('not started');
  return game;
};
const placing = (game: TimelineGame): PlacingTurn => {
  if (game.phase !== 'placing') throw new Error(game.phase);
  return game;
};
const songCounts = ({ players }: Pick<TimelineGame, 'players'>) =>
  players.map(({ songs }) => songs.length);
/** With years in rising order the last gap is right and the first one wrong. */
const play = (game: TimelineGame, deck: Deck, right: boolean) => {
  const turn = placing(game);
  const own = turn.players.find(({ id }) => id === turn.playerId)!.songs;
  return nextTurn(placeSong(turn, right ? own.length : 0), deck, first);
};

describe('isRightGap', () => {
  const timeline = [song(1980), song(1990), song(2000)];
  const rightGaps = (year: string, songs = timeline) =>
    [0, 1, 2, 3].filter((gap) => gap <= songs.length && isRightGap(songs, gap, year));

  it('has one right gap for a year of its own', () => {
    expect(rightGaps('1970')).toEqual([0]);
    expect(rightGaps('1985')).toEqual([1]);
    expect(rightGaps('1995')).toEqual([2]);
    expect(rightGaps('2010')).toEqual([3]);
  });

  it('takes both sides of a song of the same year', () => {
    expect(rightGaps('1980')).toEqual([0, 1]);
    expect(rightGaps('1990')).toEqual([1, 2]);
    expect(rightGaps('2000')).toEqual([2, 3]);
    expect(rightGaps('1990', [song(1990), song(1990)])).toEqual([0, 1, 2]);
  });
});

describe('with the decade enough', () => {
  const turn = (
    year: number,
    gap: number | null,
    own = [1979, 1984, 1987, 1990],
  ): RevealedTurn => ({
    phase: 'revealed',
    target: 10,
    round: 1,
    played: [],
    players: [
      { ...ANNA, decadeIsEnough: true, songs: own.map(song) },
      { ...BEN, songs: own.map(song) },
    ],
    playerId: 'a',
    song: song(year),
    gap,
  });
  const rightGaps = (year: number, playerId = 'a', own?: number[]) => {
    const inFirst = turn(year, 0, own);
    return Array.from({ length: inFirst.players[0].songs.length + 1 }, (_, gap) => gap).filter(
      (gap) => verdictOf({ ...inFirst, gap, playerId }) === 'right',
    );
  };
  const yearsAfter = (revealed: RevealedTurn) =>
    playersAfter(revealed)[0].songs.map(({ year }) => Number(year));

  it('takes every gap next to a song of the decade, for the marked player only', () => {
    expect(rightGaps(1981)).toEqual([1, 2, 3]);
    expect(rightGaps(1981, 'b')).toEqual([1]);
  });

  it('draws the line between 1979 and 1980, and between 1989 and 1990', () => {
    expect(rightGaps(1980, 'a', [1979, 1989, 1990])).toEqual([1, 2]);
    expect(rightGaps(1970, 'a', [1979, 1989, 1990])).toEqual([0, 1]);
    expect(rightGaps(1999, 'a', [1979, 1989, 1990])).toEqual([2, 3]);
  });

  it('keeps the normal rule where no neighbour is from the decade', () => {
    expect(rightGaps(1965)).toEqual([0]);
    expect(rightGaps(2005)).toEqual([4]);
    expect(rightGaps(1985, 'a', [1970, 1999])).toEqual([1]);
  });

  it('puts the song at its year, so that the timeline stays in order', () => {
    expect(positionOf(turn(1981, 3))).toBe(1);
    expect(yearsAfter(turn(1981, 3))).toEqual([1979, 1981, 1984, 1987, 1990]);
    expect(yearsAfter(turn(1989, 1))).toEqual([1979, 1984, 1987, 1989, 1990]);
  });

  it('leaves a song in the chosen gap when the year is right there', () => {
    expect(positionOf(turn(1984, 1))).toBe(1);
    expect(positionOf(turn(1984, 2))).toBe(2);
  });

  it('gives no place to a wrong song or one without a choice', () => {
    expect(positionOf(turn(1981, 4))).toBeNull();
    expect(positionOf(turn(1981, null))).toBeNull();
    expect(verdictOf(turn(1981, null))).toBe('void');
  });

  it('keeps the mark of a player for the whole game', () => {
    const deck = years(8);
    const game = play(start(deck, [{ ...ANNA, decadeIsEnough: true }, BEN]), deck, true);
    expect(game.players.map(({ decadeIsEnough }) => !!decadeIsEnough)).toEqual([true, false]);
  });
});

describe('startTimelineGame', () => {
  it('deals every player a song of their own and draws another one for the first player', () => {
    const game = start(years(6));
    expect(game).toMatchObject({ phase: 'placing', playerId: 'a', round: 1, song: song(2002) });
    expect(game.players.map(({ songs }) => songs)).toEqual([[song(2000)], [song(2001)]]);
    expect(game.played).toEqual(['id2000', 'id2001', 'id2002']);
  });

  it('never draws a song without a year', () => {
    const undated = { title: 'U', artist: 'A', youtubeId: 'undated' };
    const deck = deckOf(undated, ...Object.values(years(6).cards));
    expect(countFresh(deck)).toBe(6);
    expect(start(deck).played).not.toContain('undated');
  });

  it('does not start with too few different songs with a year, or without players', () => {
    expect(startTimelineGame(years(5), [ANNA, BEN], 3, first)).toBeNull();
    const twice = deckOf(...Object.values(years(5).cards), song(2000));
    expect(startTimelineGame(twice, [ANNA, BEN], 3, first)).toBeNull();
    expect(startTimelineGame(years(5), [], 3, first)).toBeNull();
  });
});

describe('a turn', () => {
  const deck = years(20);

  it('puts a right song into the timeline and discards a wrong one', () => {
    const right = placeSong(start(deck), 1);
    expect(verdictOf(right)).toBe('right');
    expect(playersAfter(right)[0].songs).toEqual([song(2000), song(2002)]);
    const wrong = placeSong(start(deck), 0);
    expect(verdictOf(wrong)).toBe('wrong');
    expect(songCounts({ players: playersAfter(wrong) })).toEqual([1, 1]);
  });

  it('hands over to the next player and counts the rounds', () => {
    const second = placing(play(start(deck), deck, true));
    expect(second).toMatchObject({ playerId: 'b', round: 1, song: song(2003) });
    expect(play(second, deck, false)).toMatchObject({ playerId: 'a', round: 2 });
  });

  it('goes by a year corrected after the solution', () => {
    const wrong = placeSong(start(deck), 0);
    const fixed: RevealedTurn = replaceSong(wrong, { ...song(1999), youtubeId: 'other' });
    expect(verdictOf(fixed)).toBe('right');
    expect(fixed.played).toEqual(['id2000', 'id2001', 'other']);
    expect(verdictOf({ ...wrong, song: { ...wrong.song, year: undefined } })).toBe('void');
  });

  it('gives the same player another song when one was skipped or given away', () => {
    const game = start(deck);
    const skipped = skipSong(game, deck, first);
    expect(skipped).toMatchObject({ phase: 'placing', playerId: 'a', round: 1, song: song(2003) });
    expect(songCounts(skipped)).toEqual([1, 1]);
    expect(skipped.played).toContain('id2002');
    const solo = start(deck, [ANNA]);
    expect(skipSong(solo, deck, first)).toMatchObject({ playerId: 'a', round: 1 });
  });
});

describe('the end', () => {
  it('lets everybody finish the round, so a tie is possible', () => {
    const deck = years(20);
    let game: TimelineGame = start(deck);
    for (let i = 0; i < 3; i++) game = play(game, deck, true);
    // Anna has three songs now, and Ben still has his turn.
    expect(game).toMatchObject({ phase: 'placing', playerId: 'b' });
    expect(songCounts(game)).toEqual([3, 2]);
    const tie = play(game, deck, true);
    expect(tie.phase).toBe('finished');
    expect(winners(tie.players).map(({ name }) => name)).toEqual(['Anna', 'Ben']);
    const won = play(game, deck, false);
    expect(won.phase).toBe('finished');
    expect(winners(won.players).map(({ name }) => name)).toEqual(['Anna']);
  });

  it('ends a solo run at the target', () => {
    const deck = years(20);
    let game: TimelineGame = start(deck, [ANNA]);
    game = play(game, deck, false);
    game = play(game, deck, true);
    game = play(game, deck, true);
    expect(game).toMatchObject({ phase: 'finished', round: 3 });
  });

  it('ends before a round the playlist is too short for, and never repeats a song', () => {
    const deck = years(7);
    let game: TimelineGame = start(deck);
    const heard = new Set<string>();
    while (game.phase === 'placing') {
      expect(heard.has(game.song.youtubeId)).toBe(false);
      heard.add(game.song.youtubeId);
      game = play(game, deck, false);
    }
    // Two first songs and two rounds; the seventh song would be a turn for Anna alone.
    expect(heard.size).toBe(4);
    expect(songCounts(game)).toEqual([1, 1]);
  });

  it('ends when no song is left to replace a skipped one', () => {
    const deck = years(6);
    let game: TimelineGame = start(deck);
    for (let i = 0; i < 3; i++) game = skipSong(placing(game), deck, first);
    const last = placeSong(placing(game), 1);
    expect(upNext(last, deck)).toBeNull();
    expect(skipSong(placing(game), deck, first).phase).toBe('finished');
  });
});
